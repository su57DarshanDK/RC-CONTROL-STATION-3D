import {
  COMMAND_ENDPOINTS,
  DIRECTION_LABELS,
  ESP32_DEFAULTS,
  type CommandLogEntry,
  type CommandSource,
  type Esp32CommandResult,
  type Esp32ConnectionConfig,
  type MotorControllerSnapshot,
  type MotorDirection,
} from '../types/controller';
import {
  CommandScheduler,
  type CommandCancelledEvent,
  type DispatchCompleteEvent,
  type DispatchStartEvent,
  type QueuedCommandEvent,
  type SendCommandFn,
} from './commandScheduler';

export type { SendCommandFn };

export interface MotorControllerOptions {
  sendCommand: SendCommandFn;
  keepAliveIntervalMs?: number;
  maxConsecutiveFailures?: number;
  maxLogs?: number;
  delayedAckThresholdMs?: number;
  stallRecoveryMs?: number;
  onLinkLost?: (reason: string) => void;
  onCommandSuccess?: (timestamp: number) => void;
}

export class MotorController {
  private readonly sendCommandFn: SendCommandFn;
  private readonly keepAliveIntervalMs: number;
  private readonly maxConsecutiveFailures: number;
  private readonly maxLogs: number;
  private readonly delayedAckThresholdMs: number;
  private readonly stallRecoveryMs: number;
  private readonly onLinkLost?: (reason: string) => void;
  private readonly onCommandSuccess?: (timestamp: number) => void;
  private readonly scheduler: CommandScheduler;

  private config: Esp32ConnectionConfig = {
    ipAddress: ESP32_DEFAULTS.IP,
    transportMode: 'proxy',
    connectionTimeoutMs: ESP32_DEFAULTS.CONNECTION_TIMEOUT_MS,
    commandTimeoutMs: ESP32_DEFAULTS.COMMAND_TIMEOUT_MS,
  };
  private probeIdCounter = 100000;
  private connected = false;
  private keepAliveTimer: ReturnType<typeof setTimeout> | null = null;
  private stallWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private delayedAckTimer: ReturnType<typeof setTimeout> | null = null;
  private stopRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopRetryUsed = false;
  private latencySamples: number[] = [];
  private listeners = new Set<() => void>();

  private snapshot: MotorControllerSnapshot = {
    currentCommand: 's',
    pendingCommand: null,
    activeSource: 'idle',
    emergencyStopped: false,
    transmissionStatus: 'idle',
    schedulerState: 'IDLE',
    keepAliveStatus: 'STOPPED',
    isKeepAliveActive: false,
    effectiveHeartbeatMs: ESP32_DEFAULTS.KEEPALIVE_INTERVAL_MS,
    missedHeartbeatCount: 0,
    delayedAckWarning: null,
    lastDispatchedCommand: null,
    lastHttpEndpoint: null,
    lastSuccessfulResponse: null,
    lastHttpStatus: null,
    lastResponseOpaque: false,
    lastLatencyMs: null,
    avgLatencyMs: null,
    lastCommunicationAt: null,
    lastSuccessAt: null,
    lastError: null,
    successfulRequestCount: 0,
    failedRequestCount: 0,
    consecutiveFailures: 0,
    latestCommandId: 0,
    commandLogs: [],
  };

  constructor(options: MotorControllerOptions) {
    this.sendCommandFn = options.sendCommand;
    this.keepAliveIntervalMs = options.keepAliveIntervalMs ?? ESP32_DEFAULTS.KEEPALIVE_INTERVAL_MS;
    this.maxConsecutiveFailures = options.maxConsecutiveFailures ?? 4;
    this.maxLogs = options.maxLogs ?? ESP32_DEFAULTS.MAX_HISTORY_ENTRIES;
    this.delayedAckThresholdMs =
      options.delayedAckThresholdMs ?? ESP32_DEFAULTS.DELAYED_ACK_THRESHOLD_MS;
    this.stallRecoveryMs = options.stallRecoveryMs ?? ESP32_DEFAULTS.MOVEMENT_STALL_RECOVERY_MS;
    this.onLinkLost = options.onLinkLost;
    this.onCommandSuccess = options.onCommandSuccess;

    this.scheduler = new CommandScheduler({
      sendCommand: options.sendCommand,
      callbacks: {
        getConfig: () => this.config,
        onQueued: (event) => this.handleQueued(event),
        onDispatchStart: (event) => this.handleDispatchStart(event),
        onDispatchComplete: (event) => this.handleDispatchComplete(event),
        onCancelled: (event) => this.handleCancelled(event),
      },
    });
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): MotorControllerSnapshot => {
    return this.snapshot;
  };

  private emit(partial: Partial<MotorControllerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener();
    }
  }

  public activate() {
    this.scheduler.activate();
  }

  public deactivate() {
    this.clearAllTimers();
    this.scheduler.deactivate();
  }

  public updateConfig(config: Esp32ConnectionConfig) {
    this.config = { ...config };
  }

  public isMovementActive(): boolean {
    return (
      this.connected &&
      !this.snapshot.emergencyStopped &&
      (this.snapshot.currentCommand !== 's' || this.scheduler.isBusy())
    );
  }

  /**
   * Updates connection state. Never auto-resumes movement upon connection or reconnection.
   */
  public setConnected(connected: boolean) {
    const wasConnected = this.connected;
    this.connected = connected;

    this.clearAllTimers();
    this.scheduler.cancelAll('Connection state changed');

    if (!connected && wasConnected) {
      this.emit({
        currentCommand: 's',
        pendingCommand: null,
        activeSource: 'idle',
        isKeepAliveActive: false,
        keepAliveStatus: 'STOPPED',
        transmissionStatus: 'idle',
        schedulerState: 'IDLE',
      });
      return;
    }

    if (connected) {
      this.scheduler.activate();
      this.latencySamples = [];
      this.stopRetryUsed = false;
      this.emit({
        currentCommand: 's',
        pendingCommand: null,
        activeSource: 'idle',
        isKeepAliveActive: false,
        keepAliveStatus: 'STOPPED',
        effectiveHeartbeatMs: this.keepAliveIntervalMs,
        missedHeartbeatCount: 0,
        delayedAckWarning: null,
        consecutiveFailures: 0,
        lastError: null,
        transmissionStatus: 'idle',
        schedulerState: 'IDLE',
      });
    }
  }

  /**
   * Primary centralized control entry point for joystick, D-pad, and keyboard.
   */
  public setDirection(direction: MotorDirection, source: CommandSource) {
    if (direction === 's') {
      if (
        this.snapshot.currentCommand !== 's' ||
        this.snapshot.pendingCommand !== null ||
        this.keepAliveTimer !== null
      ) {
        this.stop(source);
      }
      return;
    }

    if (this.snapshot.emergencyStopped) {
      this.emit({
        transmissionStatus: 'blocked',
        schedulerState: 'HALTED',
        keepAliveStatus: 'STOPPED',
        lastError: 'Emergency Stop latched — release E-Stop before moving.',
      });
      return;
    }

    if (!this.connected) {
      this.emit({
        transmissionStatus: 'blocked',
        schedulerState: 'HALTED',
        keepAliveStatus: 'STOPPED',
        lastError: 'Connect to ESP32 before sending movement commands.',
      });
      return;
    }

    // Already actively driving this exact direction with active heartbeat: avoid redundant HTTP spam.
    if (this.snapshot.currentCommand === direction && this.snapshot.isKeepAliveActive) {
      if (this.snapshot.activeSource !== source) {
        this.emit({ activeSource: source });
      }
      return;
    }

    this.clearAllTimers();
    this.stopRetryUsed = false;
    this.scheduler.activate();

    this.emit({
      currentCommand: direction,
      activeSource: source,
      lastError: null,
      delayedAckWarning: null,
      isKeepAliveActive: true,
      keepAliveStatus: 'WAITING_ACK',
      schedulerState: 'DISPATCHING',
    });

    this.scheduler.schedule(direction, source);
  }

  /**
   * Stops movement cleanly without flooding repeated STOP requests when already idle/stopped.
   */
  public stop(source: CommandSource = 'safety') {
    this.clearAllTimers();
    this.stopRetryUsed = false;

    const inFlight = this.scheduler.getInFlightInfo();
    const needsDispatch =
      this.snapshot.currentCommand !== 's' ||
      this.snapshot.pendingCommand !== null ||
      (inFlight !== null && inFlight.direction !== 's') ||
      source === 'estop';

    this.emit({
      currentCommand: 's',
      activeSource: source === 'estop' ? 'estop' : 'idle',
      isKeepAliveActive: false,
      keepAliveStatus: 'STOPPED',
      delayedAckWarning: null,
      schedulerState: needsDispatch && this.connected ? 'DISPATCHING' : 'IDLE',
    });

    if (needsDispatch && this.connected) {
      this.scheduler.activate();
      this.scheduler.schedule('s', source);
    } else {
      this.scheduler.cancelAll('Stopped locally');
    }
  }

  /**
   * Manual STOP button: transmits /cmd?m=s when connected (avoids duplicate spam if STOP is already in flight).
   */
  public forceStop(source: CommandSource = 'dpad') {
    this.clearAllTimers();
    this.stopRetryUsed = false;

    this.emit({
      currentCommand: 's',
      activeSource: source === 'estop' ? 'estop' : 'idle',
      isKeepAliveActive: false,
      keepAliveStatus: 'STOPPED',
      delayedAckWarning: null,
      lastError: null,
      schedulerState: this.connected ? 'DISPATCHING' : 'IDLE',
    });

    if (this.connected) {
      this.scheduler.activate();
      this.scheduler.schedule('s', source);
    } else if (source === 'dpad') {
      this.emit({
        transmissionStatus: 'blocked',
        lastError: 'Not connected to ESP32 — local drive state set to STOP.',
      });
    }
  }

  public async sendStopBeforeDisconnect(): Promise<void> {
    this.clearAllTimers();
    this.stopRetryUsed = false;
    this.scheduler.cancelAll('Manual disconnect STOP');
    this.emit({
      currentCommand: 's',
      pendingCommand: null,
      activeSource: 'safety',
      isKeepAliveActive: false,
      keepAliveStatus: 'STOPPED',
      delayedAckWarning: null,
      schedulerState: 'IDLE',
    });

    const cmdId = this.scheduler.allocateCommandId();
    const timestamp = Date.now();
    const pendingEntry: CommandLogEntry = {
      commandId: cmdId,
      direction: 's',
      label: 'STOP',
      method: 'GET',
      endpoint: COMMAND_ENDPOINTS.s,
      source: 'safety',
      status: 'DISPATCHING',
      httpStatus: null,
      responseText: 'Sending STOP prior to disconnect',
      latencyMs: null,
      timestamp,
      heartbeatIntervalMs: null,
      schedulerState: 'DISPATCHING',
    };
    this.emit({
      latestCommandId: Math.max(this.snapshot.latestCommandId, cmdId),
      lastDispatchedCommand: 's',
      lastHttpEndpoint: COMMAND_ENDPOINTS.s,
      commandLogs: [pendingEntry, ...this.snapshot.commandLogs].slice(0, this.maxLogs),
    });

    const result = await this.sendCommandFn(
      {
        ...this.config,
        commandTimeoutMs: Math.min(this.config.commandTimeoutMs, 1200),
      },
      's',
    );

    const updatedLogs = this.snapshot.commandLogs.map((entry) =>
      entry.commandId === cmdId
        ? {
            ...entry,
            status: result.ok ? ('HTTP ACKNOWLEDGED' as const) : ('FAILED' as const),
            httpStatus: result.httpStatus,
            responseText: result.ok ? result.responseText : result.error ?? 'Disconnect STOP failed',
            latencyMs: result.latencyMs,
            opaque: result.opaque,
            errorCode: result.errorCode,
            error: result.error,
            schedulerState: 'IDLE' as const,
          }
        : entry,
    );

    this.emit({
      lastHttpStatus: result.httpStatus,
      lastLatencyMs: result.latencyMs,
      commandLogs: updatedLogs,
    });
  }

  public triggerEmergencyStop() {
    this.clearAllTimers();
    this.stopRetryUsed = false;

    this.emit({
      emergencyStopped: true,
      currentCommand: 's',
      pendingCommand: null,
      activeSource: 'estop',
      isKeepAliveActive: false,
      keepAliveStatus: 'STOPPED',
      delayedAckWarning: null,
      schedulerState: 'HALTED',
      lastError: 'EMERGENCY STOP ENGAGED — motors locked until released.',
    });

    if (this.connected) {
      this.scheduler.activate();
      this.scheduler.schedule('s', 'estop', { emergency: true });
    } else {
      this.scheduler.cancelAll('Emergency Stop');
    }
  }

  public releaseEmergencyStop() {
    this.clearAllTimers();
    this.stopRetryUsed = false;
    this.emit({
      emergencyStopped: false,
      currentCommand: 's',
      pendingCommand: null,
      activeSource: 'idle',
      isKeepAliveActive: false,
      keepAliveStatus: 'STOPPED',
      delayedAckWarning: null,
      lastError: null,
      transmissionStatus: 'idle',
      schedulerState: 'IDLE',
    });
  }

  public clearLogs() {
    this.emit({ commandLogs: [] });
  }

  public recordProbeStart(endpoint: '/' | '/status'): number {
    const commandId = ++this.probeIdCounter;
    const entry: CommandLogEntry = {
      commandId,
      direction: null,
      label: endpoint === '/' ? 'PROBE /' : 'STATUS',
      method: 'GET',
      endpoint,
      source: 'probe',
      status: 'DISPATCHING',
      httpStatus: null,
      responseText: `Probing ${endpoint}...`,
      latencyMs: null,
      timestamp: Date.now(),
      heartbeatIntervalMs: null,
      schedulerState: this.snapshot.schedulerState,
    };
    this.emit({
      lastHttpEndpoint: endpoint,
      transmissionStatus: 'sending',
      commandLogs: [entry, ...this.snapshot.commandLogs].slice(0, this.maxLogs),
    });
    return commandId;
  }

  public recordProbeFinish(
    commandId: number,
    endpoint: '/' | '/status',
    result: Esp32CommandResult,
  ) {
    const now = Date.now();
    const updatedLogs = this.snapshot.commandLogs.map((entry) => {
      if (entry.commandId !== commandId) return entry;
      if (result.aborted) {
        return {
          ...entry,
          status: 'CANCELLED' as const,
          responseText: 'Probe cancelled',
          cancellationReason: 'Probe cancelled',
          latencyMs: result.latencyMs,
        };
      }
      if (result.ok) {
        return {
          ...entry,
          status: 'HTTP ACKNOWLEDGED' as const,
          httpStatus: result.httpStatus,
          responseText: result.responseText,
          latencyMs: result.latencyMs,
          opaque: result.opaque,
        };
      }
      return {
        ...entry,
        status: 'FAILED' as const,
        httpStatus: result.httpStatus,
        responseText: result.error ?? 'Probe failed',
        latencyMs: result.latencyMs,
        errorCode: result.errorCode,
        error: result.error,
      };
    });

    if (result.aborted) {
      this.emit({ commandLogs: updatedLogs });
      return;
    }

    if (result.ok) {
      if (result.latencyMs !== null) {
        this.latencySamples = [...this.latencySamples.slice(-11), result.latencyMs];
      }
      const avgLatencyMs =
        this.latencySamples.length > 0
          ? Math.round(this.latencySamples.reduce((a, b) => a + b, 0) / this.latencySamples.length)
          : null;

      this.emit({
        transmissionStatus: 'success',
        lastHttpEndpoint: endpoint,
        lastSuccessfulResponse: result.responseText,
        lastHttpStatus: result.httpStatus,
        lastResponseOpaque: result.opaque,
        lastLatencyMs: result.latencyMs,
        avgLatencyMs,
        lastCommunicationAt: now,
        lastSuccessAt: now,
        lastError: null,
        successfulRequestCount: this.snapshot.successfulRequestCount + 1,
        commandLogs: updatedLogs,
      });
      return;
    }

    this.emit({
      transmissionStatus: result.timedOut ? 'timeout' : 'error',
      lastHttpEndpoint: endpoint,
      lastHttpStatus: result.httpStatus,
      lastLatencyMs: result.latencyMs,
      lastCommunicationAt: now,
      lastError: result.error ?? 'Probe failed',
      failedRequestCount: this.snapshot.failedRequestCount + 1,
      commandLogs: updatedLogs,
    });
  }

  public dispose() {
    this.deactivate();
    this.listeners.clear();
  }

  private clearKeepAliveTimer() {
    if (this.keepAliveTimer !== null) {
      clearTimeout(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  private clearStallWatchdogs() {
    if (this.stallWatchdogTimer !== null) {
      clearTimeout(this.stallWatchdogTimer);
      this.stallWatchdogTimer = null;
    }
    if (this.delayedAckTimer !== null) {
      clearTimeout(this.delayedAckTimer);
      this.delayedAckTimer = null;
    }
  }

  private clearStopRetryTimer() {
    if (this.stopRetryTimer !== null) {
      clearTimeout(this.stopRetryTimer);
      this.stopRetryTimer = null;
    }
  }

  private clearAllTimers() {
    this.clearKeepAliveTimer();
    this.clearStallWatchdogs();
    this.clearStopRetryTimer();
  }

  /**
   * Arms bounded recovery watchdogs whenever a movement request is in flight so one stalled HTTP packet
   * can NEVER silently exceed the 700ms firmware timeout without warning and recovery.
   */
  private armMovementWatchdogs(commandId: number, direction: MotorDirection, source: CommandSource) {
    this.clearStallWatchdogs();
    if (
      !this.connected ||
      this.snapshot.emergencyStopped ||
      direction === 's' ||
      this.snapshot.currentCommand !== direction
    ) {
      return;
    }

    this.delayedAckTimer = setTimeout(() => {
      this.delayedAckTimer = null;
      const inFlight = this.scheduler.getInFlightInfo();
      if (!inFlight || inFlight.commandId !== commandId) return;
      this.emit({
        delayedAckWarning: `Delayed ACK (>${this.delayedAckThresholdMs}ms) on ${DIRECTION_LABELS[direction]} — 700ms FW timeout margin shrinking`,
      });
    }, this.delayedAckThresholdMs);

    this.stallWatchdogTimer = setTimeout(() => {
      this.stallWatchdogTimer = null;
      const inFlight = this.scheduler.getInFlightInfo();
      if (
        !inFlight ||
        inFlight.commandId !== commandId ||
        !this.connected ||
        this.snapshot.emergencyStopped ||
        this.snapshot.currentCommand !== direction ||
        !this.snapshot.isKeepAliveActive
      ) {
        return;
      }

      const nextFailures = this.snapshot.consecutiveFailures + 1;
      const nextMissed = this.snapshot.missedHeartbeatCount + 1;
      const reason = `Heartbeat missed (>${this.stallRecoveryMs}ms stall on ${DIRECTION_LABELS[direction]}) — bounded recovery`;

      this.emit({
        missedHeartbeatCount: nextMissed,
        consecutiveFailures: nextFailures,
        failedRequestCount: this.snapshot.failedRequestCount + 1,
        delayedAckWarning: `Heartbeat #${nextMissed} missed on ${DIRECTION_LABELS[direction]} (>${this.stallRecoveryMs}ms) — preempted before 700ms FW cutoff`,
      });

      if (nextFailures >= this.maxConsecutiveFailures) {
        this.connected = false;
        this.clearAllTimers();
        this.scheduler.cancelAll(reason);
        this.emit({
          currentCommand: 's',
          pendingCommand: null,
          activeSource: 'idle',
          isKeepAliveActive: false,
          keepAliveStatus: 'STOPPED',
          schedulerState: 'HALTED',
          lastError: reason,
        });
        this.onLinkLost?.(reason);
        return;
      }

      // Bounded recovery: preempt the hung movement socket and immediately dispatch a fresh heartbeat
      this.scheduler.preemptStalledMovement(direction, source === 'idle' ? 'keepalive' : source, reason);
    }, this.stallRecoveryMs);
  }

  /**
   * Schedules the next keepalive after the previous request settles, adapting to measured latency
   * while remaining safely below the firmware's 700ms timeout.
   */
  private scheduleAdaptiveKeepAlive(
    direction: MotorDirection,
    source: CommandSource,
    lastRttMs: number | null,
  ) {
    this.clearKeepAliveTimer();
    if (
      !this.connected ||
      this.snapshot.emergencyStopped ||
      this.snapshot.currentCommand !== direction ||
      direction === 's' ||
      !this.snapshot.isKeepAliveActive
    ) {
      return;
    }

    const rtt = Math.min(
      lastRttMs ?? 20,
      this.keepAliveIntervalMs - ESP32_DEFAULTS.MIN_KEEPALIVE_GAP_MS,
    );
    const delayMs = Math.max(ESP32_DEFAULTS.MIN_KEEPALIVE_GAP_MS, this.keepAliveIntervalMs - rtt);

    this.emit({
      schedulerState: 'KEEPALIVE',
      keepAliveStatus: 'ACTIVE',
      effectiveHeartbeatMs: delayMs,
    });

    this.keepAliveTimer = setTimeout(() => {
      this.keepAliveTimer = null;
      if (
        !this.connected ||
        this.snapshot.emergencyStopped ||
        this.snapshot.currentCommand !== direction ||
        !this.snapshot.isKeepAliveActive
      ) {
        return;
      }
      this.scheduler.schedule(direction, source === 'idle' ? 'keepalive' : source, {
        forceRefresh: true,
      });
    }, delayMs);
  }

  private handleQueued(event: QueuedCommandEvent) {
    const entry: CommandLogEntry = {
      commandId: event.commandId,
      direction: event.direction,
      label: DIRECTION_LABELS[event.direction],
      method: 'GET',
      endpoint: COMMAND_ENDPOINTS[event.direction],
      source: event.source,
      status: 'QUEUED',
      httpStatus: null,
      responseText: 'Queued behind active HTTP request',
      latencyMs: null,
      timestamp: event.timestamp,
      heartbeatIntervalMs: event.direction === 's' ? null : this.snapshot.effectiveHeartbeatMs,
      schedulerState: 'QUEUED',
    };

    this.emit({
      pendingCommand: event.direction,
      latestCommandId: Math.max(this.snapshot.latestCommandId, event.commandId),
      schedulerState: 'QUEUED',
      transmissionStatus: 'queued',
      commandLogs: [entry, ...this.snapshot.commandLogs].slice(0, this.maxLogs),
    });
  }

  private handleDispatchStart(event: DispatchStartEvent) {
    const existing = this.snapshot.commandLogs.some((item) => item.commandId === event.commandId);
    const hbInterval = event.direction === 's' ? null : this.snapshot.effectiveHeartbeatMs;

    const updatedLogs: CommandLogEntry[] = existing
      ? this.snapshot.commandLogs.map((item) =>
          item.commandId === event.commandId
            ? {
                ...item,
                status: 'DISPATCHING',
                responseText: 'Awaiting ESP32 HTTP response',
                timestamp: event.startedAt,
                heartbeatIntervalMs: hbInterval,
                schedulerState: 'DISPATCHING' as const,
              }
            : item,
        )
      : [
          {
            commandId: event.commandId,
            direction: event.direction,
            label: DIRECTION_LABELS[event.direction],
            method: 'GET' as const,
            endpoint: COMMAND_ENDPOINTS[event.direction],
            source: event.source,
            status: 'DISPATCHING' as const,
            httpStatus: null,
            responseText: 'Awaiting ESP32 HTTP response',
            latencyMs: null,
            timestamp: event.startedAt,
            heartbeatIntervalMs: hbInterval,
            schedulerState: 'DISPATCHING' as const,
          },
          ...this.snapshot.commandLogs,
        ].slice(0, this.maxLogs);

    this.emit({
      pendingCommand: this.scheduler.getPendingDirection(),
      latestCommandId: Math.max(this.snapshot.latestCommandId, event.commandId),
      lastDispatchedCommand: event.direction,
      lastHttpEndpoint: COMMAND_ENDPOINTS[event.direction],
      transmissionStatus: 'sending',
      schedulerState: 'DISPATCHING',
      commandLogs: updatedLogs,
    });

    if (event.direction !== 's') {
      this.armMovementWatchdogs(event.commandId, event.direction, event.source);
    } else {
      this.clearStallWatchdogs();
    }
  }

  private handleCancelled(event: CommandCancelledEvent) {
    const updatedLogs = this.snapshot.commandLogs.map((entry) =>
      entry.commandId === event.commandId
        ? {
            ...entry,
            status: 'CANCELLED' as const,
            responseText: event.reason,
            cancellationReason: event.reason,
            latencyMs: entry.latencyMs ?? event.elapsedMs,
            schedulerState: this.snapshot.schedulerState,
          }
        : entry,
    );

    this.emit({
      pendingCommand: this.scheduler.getPendingDirection(),
      commandLogs: updatedLogs,
    });
  }

  private handleDispatchComplete(event: DispatchCompleteEvent) {
    this.clearStallWatchdogs();
    const { commandId, direction, source, result, elapsedMs, isLatest, hasPending } = event;
    const measuredLatency = result.latencyMs ?? elapsedMs;
    const isDelayed = result.ok && measuredLatency > this.delayedAckThresholdMs;

    const updatedLogs = this.snapshot.commandLogs.map((entry) => {
      if (entry.commandId !== commandId) return entry;
      if (result.aborted) {
        return {
          ...entry,
          status: 'CANCELLED' as const,
          responseText: entry.cancellationReason ?? 'Cancelled / preempted',
          cancellationReason: entry.cancellationReason ?? 'Cancelled / preempted',
          latencyMs: measuredLatency,
        };
      }
      if (result.ok) {
        return {
          ...entry,
          status: 'HTTP ACKNOWLEDGED' as const,
          httpStatus: result.httpStatus,
          responseText: result.responseText,
          latencyMs: measuredLatency,
          opaque: result.opaque,
          delayedAck: isDelayed,
        };
      }
      return {
        ...entry,
        status: 'FAILED' as const,
        httpStatus: result.httpStatus,
        responseText: result.error ?? 'Request failed',
        latencyMs: measuredLatency,
        errorCode: result.errorCode,
        error: result.error,
      };
    });

    // Never allow a superseded or aborted response to overwrite newer command UI state
    if (!isLatest || result.aborted) {
      this.emit({
        pendingCommand: this.scheduler.getPendingDirection(),
        commandLogs: updatedLogs,
      });
      return;
    }

    const now = Date.now();

    if (result.ok) {
      if (direction === 's') {
        this.stopRetryUsed = false;
      }
      this.latencySamples = [...this.latencySamples.slice(-11), measuredLatency];
      const avgLatencyMs = Math.round(
        this.latencySamples.reduce((acc, v) => acc + v, 0) / this.latencySamples.length,
      );

      const shouldKeepAlive =
        !hasPending &&
        this.connected &&
        !this.snapshot.emergencyStopped &&
        this.snapshot.currentCommand === direction &&
        direction !== 's' &&
        this.snapshot.isKeepAliveActive;

      const delayedWarning = isDelayed
        ? `Delayed ACK (${measuredLatency}ms) on ${DIRECTION_LABELS[direction]} — close to 700ms FW timeout`
        : null;

      this.emit({
        pendingCommand: this.scheduler.getPendingDirection(),
        transmissionStatus: 'success',
        schedulerState: shouldKeepAlive
          ? 'KEEPALIVE'
          : this.snapshot.emergencyStopped
            ? 'HALTED'
            : 'IDLE',
        keepAliveStatus: shouldKeepAlive ? 'ACTIVE' : 'STOPPED',
        delayedAckWarning: delayedWarning,
        lastSuccessfulResponse: result.responseText,
        lastHttpStatus: result.httpStatus,
        lastResponseOpaque: result.opaque,
        lastLatencyMs: measuredLatency,
        avgLatencyMs,
        lastCommunicationAt: now,
        lastSuccessAt: now,
        lastError: this.snapshot.emergencyStopped
          ? 'EMERGENCY STOP ENGAGED — motors locked until released.'
          : null,
        successfulRequestCount: this.snapshot.successfulRequestCount + 1,
        consecutiveFailures: 0,
        commandLogs: updatedLogs,
      });

      this.onCommandSuccess?.(now);

      if (shouldKeepAlive) {
        this.scheduleAdaptiveKeepAlive(direction, source, measuredLatency);
      }
      return;
    }

    const nextFailures = this.snapshot.consecutiveFailures + 1;
    const failureMessage = result.error ?? 'Command transmission failed';

    this.emit({
      pendingCommand: this.scheduler.getPendingDirection(),
      transmissionStatus: result.timedOut ? 'timeout' : 'error',
      schedulerState: 'HALTED',
      keepAliveStatus: 'STOPPED',
      delayedAckWarning: `${DIRECTION_LABELS[direction]} failed (${measuredLatency}ms): ${failureMessage}`,
      lastHttpStatus: result.httpStatus,
      lastLatencyMs: measuredLatency,
      lastCommunicationAt: now,
      lastError: failureMessage,
      failedRequestCount: this.snapshot.failedRequestCount + 1,
      consecutiveFailures: nextFailures,
      commandLogs: updatedLogs,
    });

    // Bounded 1-time fast retry for STOP if a STOP failed right after preempting a stalled socket
    if (direction === 's' && this.connected && !this.stopRetryUsed && nextFailures < this.maxConsecutiveFailures) {
      this.stopRetryUsed = true;
      this.clearStopRetryTimer();
      this.stopRetryTimer = setTimeout(() => {
        this.stopRetryTimer = null;
        if (this.connected && this.snapshot.currentCommand === 's') {
          this.scheduler.schedule('s', 'safety');
        }
      }, 50);
      return;
    }

    if (nextFailures >= this.maxConsecutiveFailures) {
      this.connected = false;
      this.clearAllTimers();
      this.scheduler.cancelAll('Link lost after consecutive failures');
      this.emit({
        currentCommand: 's',
        pendingCommand: null,
        activeSource: 'idle',
        isKeepAliveActive: false,
        keepAliveStatus: 'STOPPED',
        schedulerState: 'HALTED',
      });
      this.onLinkLost?.(failureMessage);
      return;
    }

    // Retry active movement heartbeat promptly after transient single-packet failure
    if (
      this.connected &&
      !this.snapshot.emergencyStopped &&
      this.snapshot.currentCommand === direction &&
      direction !== 's' &&
      this.snapshot.isKeepAliveActive
    ) {
      this.scheduleAdaptiveKeepAlive(direction, source, this.keepAliveIntervalMs);
    }
  }
}
