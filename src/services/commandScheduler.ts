import type {
  CommandSource,
  Esp32CommandResult,
  Esp32ConnectionConfig,
  MotorDirection,
} from '../types/controller';

export type SendCommandFn = (
  config: Esp32ConnectionConfig,
  direction: MotorDirection,
  signal?: AbortSignal,
) => Promise<Esp32CommandResult>;

export interface QueuedCommandEvent {
  commandId: number;
  direction: MotorDirection;
  source: CommandSource;
  timestamp: number;
  cancelledCommandId: number | null;
}

export interface DispatchStartEvent {
  commandId: number;
  direction: MotorDirection;
  source: CommandSource;
  startedAt: number;
}

export interface DispatchCompleteEvent {
  commandId: number;
  direction: MotorDirection;
  source: CommandSource;
  result: Esp32CommandResult;
  elapsedMs: number;
  isLatest: boolean;
  hasPending: boolean;
}

export interface CommandCancelledEvent {
  commandId: number;
  direction: MotorDirection;
  elapsedMs: number;
  reason: string;
}

export interface CommandSchedulerCallbacks {
  getConfig: () => Esp32ConnectionConfig;
  onQueued: (event: QueuedCommandEvent) => void;
  onDispatchStart: (event: DispatchStartEvent) => void;
  onDispatchComplete: (event: DispatchCompleteEvent) => void;
  onCancelled: (event: CommandCancelledEvent) => void;
}

interface InFlightTask {
  commandId: number;
  direction: MotorDirection;
  source: CommandSource;
  startedAt: number;
  controller: AbortController;
}

interface PendingTask {
  commandId: number;
  direction: MotorDirection;
  source: CommandSource;
  timestamp: number;
}

export interface CommandSchedulerOptions {
  sendCommand: SendCommandFn;
  callbacks: CommandSchedulerCallbacks;
  /** Max ms to let a fast movement request finish before STOP preempts (default 40ms). */
  stopPreemptMs?: number;
  /** Max ms to let a healthy request finish before a new direction preempts (default 200ms). */
  movePreemptMs?: number;
}

/**
 * Low-latency, latest-command-wins HTTP command scheduler.
 *
 * Pipeline guarantees:
 * - Assigns a unique commandId to every queued/dispatched command.
 * - Prevents overlapping HTTP requests when healthy (single active socket to ESP32).
 * - STOP preempts stalled movement immediately (<=40ms) and Emergency STOP preempts at 0ms.
 * - Exposes preemptStalledMovement() so long-press heartbeats never stall past the 700ms firmware timeout.
 */
export class CommandScheduler {
  private readonly sendCommandFn: SendCommandFn;
  private readonly callbacks: CommandSchedulerCallbacks;
  private readonly stopPreemptMs: number;
  private readonly movePreemptMs: number;

  private inFlight: InFlightTask | null = null;
  private pending: PendingTask | null = null;
  private commandCounter = 0;
  private preemptTimer: ReturnType<typeof setTimeout> | null = null;
  private active = true;

  constructor(options: CommandSchedulerOptions) {
    this.sendCommandFn = options.sendCommand;
    this.callbacks = options.callbacks;
    this.stopPreemptMs = options.stopPreemptMs ?? 40;
    this.movePreemptMs = options.movePreemptMs ?? 200;
  }

  public activate() {
    this.active = true;
  }

  public deactivate() {
    this.cancelAll('Control session deactivated');
    this.active = false;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getLatestCommandId(): number {
    return this.commandCounter;
  }

  public allocateCommandId(): number {
    return ++this.commandCounter;
  }

  public getPendingDirection(): MotorDirection | null {
    return this.pending?.direction ?? null;
  }

  public isBusy(): boolean {
    return this.inFlight !== null;
  }

  public getInFlightInfo(): { commandId: number; direction: MotorDirection; elapsedMs: number } | null {
    if (!this.inFlight) return null;
    return {
      commandId: this.inFlight.commandId,
      direction: this.inFlight.direction,
      elapsedMs: Date.now() - this.inFlight.startedAt,
    };
  }

  /**
   * Preempts a stalled movement request during long-press and immediately schedules a fresh recovery command.
   */
  public preemptStalledMovement(direction: MotorDirection, source: CommandSource, reason: string): number | null {
    if (!this.active) return null;
    this.clearPreemptTimer();
    this.cancelPending(reason);
    if (this.inFlight && this.inFlight.direction !== 's') {
      this.abortInFlight(reason);
    }
    if (this.inFlight?.direction === 's') {
      return null;
    }
    const cmdId = ++this.commandCounter;
    this.dispatchNow({ commandId: cmdId, direction, source, timestamp: Date.now() });
    return cmdId;
  }

  /**
   * Enqueues or immediately dispatches a command under latest-command-wins rules.
   */
  public schedule(
    direction: MotorDirection,
    source: CommandSource,
    options?: { emergency?: boolean; forceRefresh?: boolean },
  ): number | null {
    if (!this.active) return null;

    const emergency = options?.emergency ?? false;
    const forceRefresh = options?.forceRefresh ?? false;

    // Emergency Stop: immediately cancel pending movement, preempt any movement in flight at 0ms, and dispatch STOP.
    if (emergency && direction === 's') {
      this.clearPreemptTimer();
      this.cancelPending('Cancelled by Emergency Stop');

      if (this.inFlight && this.inFlight.direction !== 's') {
        const stalled = this.inFlight;
        this.inFlight = null;
        stalled.controller.abort();
        this.callbacks.onCancelled({
          commandId: stalled.commandId,
          direction: stalled.direction,
          elapsedMs: Date.now() - stalled.startedAt,
          reason: 'Preempted by Emergency Stop',
        });
      }

      if (this.inFlight?.direction === 's') {
        return this.inFlight.commandId;
      }

      const cmdId = ++this.commandCounter;
      this.dispatchNow({ commandId: cmdId, direction: 's', source, timestamp: Date.now() });
      return cmdId;
    }

    // Absolute STOP priority: cancel any pending movement immediately; preempt movement >= stopPreemptMs.
    if (direction === 's') {
      this.cancelPending('Cancelled by STOP priority');

      if (!this.inFlight) {
        this.clearPreemptTimer();
        const cmdId = ++this.commandCounter;
        this.dispatchNow({ commandId: cmdId, direction: 's', source, timestamp: Date.now() });
        return cmdId;
      }

      if (this.inFlight.direction === 's') {
        return this.inFlight.commandId;
      }

      const elapsed = Date.now() - this.inFlight.startedAt;
      if (elapsed >= this.stopPreemptMs) {
        this.clearPreemptTimer();
        this.abortInFlight('Preempted by STOP priority');
        const cmdId = ++this.commandCounter;
        this.dispatchNow({ commandId: cmdId, direction: 's', source, timestamp: Date.now() });
        return cmdId;
      }

      const cmdId = ++this.commandCounter;
      const now = Date.now();
      this.pending = { commandId: cmdId, direction: 's', source, timestamp: now };
      this.callbacks.onQueued({
        commandId: cmdId,
        direction: 's',
        source,
        timestamp: now,
        cancelledCommandId: null,
      });
      this.armPreemptTimer(this.stopPreemptMs - elapsed);
      return cmdId;
    }

    // Movement command ('f' | 'b' | 'l' | 'r')
    if (!this.inFlight) {
      this.clearPreemptTimer();
      this.cancelPending('Replaced by immediate movement dispatch');
      const cmdId = ++this.commandCounter;
      this.dispatchNow({ commandId: cmdId, direction, source, timestamp: Date.now() });
      return cmdId;
    }

    // Same direction already in flight and no pending override -> skip overlapping duplicate
    if (this.inFlight.direction === direction && !forceRefresh && !this.pending) {
      return this.inFlight.commandId;
    }

    // Replace any older queued command with this newer command (no backlog)
    const cancelledId = this.pending ? this.pending.commandId : null;
    const cancelledDir = this.pending ? this.pending.direction : null;
    const cancelledElapsed = this.pending ? Date.now() - this.pending.timestamp : 0;
    const cmdId = ++this.commandCounter;
    const now = Date.now();

    this.pending = { commandId: cmdId, direction, source, timestamp: now };

    if (cancelledId !== null && cancelledDir !== null) {
      this.callbacks.onCancelled({
        commandId: cancelledId,
        direction: cancelledDir,
        elapsedMs: cancelledElapsed,
        reason: `Superseded by ${direction.toUpperCase()}`,
      });
    }

    this.callbacks.onQueued({
      commandId: cmdId,
      direction,
      source,
      timestamp: now,
      cancelledCommandId: cancelledId,
    });

    const elapsed = Date.now() - this.inFlight.startedAt;
    if (elapsed >= this.movePreemptMs) {
      this.clearPreemptTimer();
      this.abortInFlight(`Preempted by ${direction.toUpperCase()} after ${elapsed}ms`);
      const next = this.consumePending();
      if (next) {
        this.dispatchNow(next);
      }
      return cmdId;
    }

    this.armPreemptTimer(this.movePreemptMs - elapsed);
    return cmdId;
  }

  public cancelAll(reason = 'Cancelled') {
    this.clearPreemptTimer();
    this.cancelPending(reason);
    this.abortInFlight(reason);
  }

  public dispose() {
    this.deactivate();
  }

  private cancelPending(reason: string) {
    if (!this.pending) return;
    const stale = this.pending;
    this.pending = null;
    this.callbacks.onCancelled({
      commandId: stale.commandId,
      direction: stale.direction,
      elapsedMs: Date.now() - stale.timestamp,
      reason,
    });
  }

  private consumePending(): PendingTask | null {
    const task = this.pending;
    this.pending = null;
    return task;
  }

  private clearPreemptTimer() {
    if (this.preemptTimer !== null) {
      clearTimeout(this.preemptTimer);
      this.preemptTimer = null;
    }
  }

  private armPreemptTimer(delayMs: number) {
    this.clearPreemptTimer();
    this.preemptTimer = setTimeout(() => {
      this.preemptTimer = null;
      if (!this.active || !this.pending) return;
      this.abortInFlight(`Preempted by ${this.pending.direction.toUpperCase()}`);
      const next = this.consumePending();
      if (next) {
        this.dispatchNow(next);
      }
    }, Math.max(0, delayMs));
  }

  private abortInFlight(reason: string) {
    if (this.inFlight) {
      const task = this.inFlight;
      this.inFlight = null;
      task.controller.abort();
      this.callbacks.onCancelled({
        commandId: task.commandId,
        direction: task.direction,
        elapsedMs: Date.now() - task.startedAt,
        reason,
      });
    }
  }

  private dispatchNow(taskMeta: PendingTask) {
    if (!this.active) return;

    const controller = new AbortController();
    const startedAt = Date.now();

    const task: InFlightTask = {
      commandId: taskMeta.commandId,
      direction: taskMeta.direction,
      source: taskMeta.source,
      startedAt,
      controller,
    };
    this.inFlight = task;

    this.callbacks.onDispatchStart({
      commandId: task.commandId,
      direction: task.direction,
      source: task.source,
      startedAt,
    });

    const config = this.callbacks.getConfig();

    void this.sendCommandFn(config, task.direction, controller.signal).then((result) => {
      const wasCurrentTask = this.inFlight === task;
      if (wasCurrentTask) {
        this.inFlight = null;
        this.clearPreemptTimer();
      }

      if (!this.active) {
        return;
      }

      const nextPending = this.pending ? this.consumePending() : null;
      const isLatest = task.commandId === this.commandCounter && nextPending === null;

      this.callbacks.onDispatchComplete({
        commandId: task.commandId,
        direction: task.direction,
        source: task.source,
        result,
        elapsedMs: result.latencyMs ?? Date.now() - startedAt,
        isLatest,
        hasPending: nextPending !== null,
      });

      if (nextPending) {
        this.dispatchNow(nextPending);
      }
    });
  }
}
