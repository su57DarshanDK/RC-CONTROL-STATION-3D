import {
  ESP32_DEFAULTS,
  type ConnectionManagerSnapshot,
  type EndpointVerification,
  type Esp32CommandResult,
  type Esp32ConnectionConfig,
} from '../types/controller';
import { isValidEsp32Host, normalizeEsp32Host } from './esp32Service';

export type ProbeFn = (
  config: Esp32ConnectionConfig,
  signal?: AbortSignal,
) => Promise<Esp32CommandResult>;

export type StopBeforeDisconnectFn = (config: Esp32ConnectionConfig) => Promise<void>;

export interface ConnectionManagerOptions {
  probeRoot: ProbeFn;
  probeStatus: ProbeFn;
  stopBeforeDisconnect: StopBeforeDisconnectFn;
  onConnected: (isRecovery: boolean) => void;
  onDisconnectedOrLost: (reason: string) => void;
  isMovementBusy?: () => boolean;
  onLogProbe?: (
    endpoint: '/' | '/status',
    phase: 'start' | 'finish',
    id: number,
    result?: Esp32CommandResult,
  ) => number;
  healthIntervalMs?: number;
  healthConfirmDelayMs?: number;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
}

const INITIAL_VERIFICATION: EndpointVerification = {
  root: {
    endpoint: '/',
    ok: null,
    httpStatus: null,
    responseText: null,
    latencyMs: null,
    opaque: false,
  },
  status: {
    endpoint: '/status',
    ok: null,
    httpStatus: null,
    responseText: null,
    latencyMs: null,
    opaque: false,
  },
  verifiedAt: null,
  opaqueResponse: false,
  note: 'Click Connect to probe GET / and GET /status on the ESP32.',
};

function summarizeBody(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '(empty body)';
  return cleaned.length > 90 ? `${cleaned.slice(0, 90)}…` : cleaned;
}

/**
 * Manages persistent ESP32 HTTP session lifetime, 5s GET /status health monitoring,
 * exponential-backoff automatic reconnection, and clean manual disconnect.
 *
 * Guarantees:
 * - No arbitrary session expiration (stays connected indefinitely past 60s+ while reachable).
 * - Zero overlapping health-check requests (next check scheduled only after current completes).
 * - Zero duplicate polling loops (existing timers cleared before scheduling new ones).
 * - Manual disconnect disables auto-reconnect, sends STOP if reachable, and cancels all timers.
 */
export class ConnectionManager {
  private readonly probeRootFn: ProbeFn;
  private readonly probeStatusFn: ProbeFn;
  private readonly stopBeforeDisconnectFn: StopBeforeDisconnectFn;
  private readonly onConnectedCb: (isRecovery: boolean) => void;
  private readonly onDisconnectedOrLostCb: (reason: string) => void;
  private readonly isMovementBusy?: () => boolean;
  private readonly onLogProbe?: ConnectionManagerOptions['onLogProbe'];

  private readonly healthIntervalMs: number;
  private readonly healthConfirmDelayMs: number;
  private readonly reconnectBaseDelayMs: number;
  private readonly reconnectMaxDelayMs: number;

  private config: Esp32ConnectionConfig = {
    ipAddress: ESP32_DEFAULTS.IP,
    transportMode: 'proxy',
    connectionTimeoutMs: ESP32_DEFAULTS.CONNECTION_TIMEOUT_MS,
    commandTimeoutMs: ESP32_DEFAULTS.COMMAND_TIMEOUT_MS,
  };

  private active = true;
  private browserOnline = true;
  private healthTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private activeAbortController: AbortController | null = null;
  private healthInFlight = false;
  private reconnectInFlight = false;
  private connectSessionNonce = 0;
  private listeners = new Set<() => void>();

  private snapshot: ConnectionManagerSnapshot = {
    status: 'disconnected',
    manuallyDisconnected: false,
    esp32Online: false,
    httpReachable: false,
    connectionLost: false,
    connectedSince: null,
    lastSuccessfulCommunicationAt: null,
    healthCheckCount: 0,
    consecutiveHealthFailures: 0,
    reconnectAttempts: 0,
    nextRetryDelayMs: null,
    statusMessage: 'Standby — connect Wi-Fi to "RC_CAR_ESP32" and click Connect.',
    lastHealthError: null,
    verification: INITIAL_VERIFICATION,
  };

  constructor(options: ConnectionManagerOptions) {
    this.probeRootFn = options.probeRoot;
    this.probeStatusFn = options.probeStatus;
    this.stopBeforeDisconnectFn = options.stopBeforeDisconnect;
    this.onConnectedCb = options.onConnected;
    this.onDisconnectedOrLostCb = options.onDisconnectedOrLost;
    this.isMovementBusy = options.isMovementBusy;
    this.onLogProbe = options.onLogProbe;

    this.healthIntervalMs = options.healthIntervalMs ?? ESP32_DEFAULTS.HEALTH_CHECK_INTERVAL_MS;
    this.healthConfirmDelayMs =
      options.healthConfirmDelayMs ?? ESP32_DEFAULTS.HEALTH_CONFIRM_DELAY_MS;
    this.reconnectBaseDelayMs =
      options.reconnectBaseDelayMs ?? ESP32_DEFAULTS.RECONNECT_BASE_DELAY_MS;
    this.reconnectMaxDelayMs =
      options.reconnectMaxDelayMs ?? ESP32_DEFAULTS.RECONNECT_MAX_DELAY_MS;
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): ConnectionManagerSnapshot => {
    return this.snapshot;
  };

  private emit(partial: Partial<ConnectionManagerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener();
    }
  }

  public activate() {
    this.active = true;
  }

  public deactivate() {
    this.active = false;
    this.clearAllTimers();
    this.abortActiveRequest();
  }

  public dispose() {
    this.deactivate();
    this.listeners.clear();
  }

  public updateConfig(config: Esp32ConnectionConfig) {
    this.config = {
      ...config,
      ipAddress: normalizeEsp32Host(config.ipAddress),
    };
  }

  public setBrowserOnline(online: boolean) {
    const wasOnline = this.browserOnline;
    this.browserOnline = online;

    if (!online) {
      // Do not falsely stay connected if Wi-Fi adapter dropped completely
      if (this.snapshot.status === 'connected') {
        this.enterReconnecting('Wi-Fi network adapter offline');
      }
      return;
    }

    if (!wasOnline && online && !this.snapshot.manuallyDisconnected && this.snapshot.status === 'reconnecting') {
      // Network came back: probe immediately rather than waiting full backoff
      this.clearReconnectTimer();
      void this.runReconnectAttempt();
    }
  }

  /**
   * User-initiated Connect. Verifies GET / and GET /status and starts persistent health monitor.
   */
  public async connect(): Promise<void> {
    const cleanIp = normalizeEsp32Host(this.config.ipAddress);
    if (!isValidEsp32Host(cleanIp)) {
      this.clearAllTimers();
      this.emit({
        status: 'error',
        manuallyDisconnected: false,
        esp32Online: false,
        httpReachable: false,
        connectionLost: true,
        statusMessage: `Invalid ESP32 IP/host "${this.config.ipAddress}". Expected e.g. 192.168.4.1.`,
      });
      return;
    }

    this.config = { ...this.config, ipAddress: cleanIp };
    this.clearAllTimers();
    this.abortActiveRequest();

    const sessionNonce = ++this.connectSessionNonce;
    const controller = new AbortController();
    this.activeAbortController = controller;

    this.onDisconnectedOrLostCb('Connecting — resetting drive state');
    this.emit({
      status: 'connecting',
      manuallyDisconnected: false,
      esp32Online: false,
      httpReachable: false,
      connectionLost: false,
      reconnectAttempts: 0,
      consecutiveHealthFailures: 0,
      nextRetryDelayMs: null,
      lastHealthError: null,
      statusMessage: `Probing ${cleanIp} via ${this.config.transportMode} (GET / & GET /status, timeout ${this.config.connectionTimeoutMs}ms)...`,
    });

    const rootLogId = this.onLogProbe?.('/', 'start', 0) ?? -1;
    const rootRes = await this.probeRootFn(this.config, controller.signal);
    if (rootLogId !== -1) {
      this.onLogProbe?.('/', 'finish', rootLogId, rootRes);
    }

    if (!this.active || sessionNonce !== this.connectSessionNonce || controller.signal.aborted) {
      return;
    }

    const rootProbe = {
      endpoint: '/',
      ok: rootRes.ok,
      httpStatus: rootRes.httpStatus,
      responseText: rootRes.ok ? summarizeBody(rootRes.responseText) : null,
      latencyMs: rootRes.latencyMs,
      opaque: rootRes.opaque,
      error: rootRes.error,
      errorCode: rootRes.errorCode,
    };

    if (!rootRes.ok) {
      const errorMsg = rootRes.error ?? 'Failed to reach GET / on ESP32';
      this.emit({
        status: 'error',
        esp32Online: false,
        httpReachable: false,
        connectionLost: true,
        lastHealthError: errorMsg,
        statusMessage: errorMsg,
        verification: {
          root: rootProbe,
          status: INITIAL_VERIFICATION.status,
          verifiedAt: Date.now(),
          opaqueResponse: rootRes.opaque,
          note: errorMsg,
        },
      });
      return;
    }

    const statusLogId = this.onLogProbe?.('/status', 'start', 0) ?? -1;
    const statusRes = await this.probeStatusFn(this.config, controller.signal);
    if (statusLogId !== -1) {
      this.onLogProbe?.('/status', 'finish', statusLogId, statusRes);
    }

    if (!this.active || sessionNonce !== this.connectSessionNonce || controller.signal.aborted) {
      return;
    }

    const statusProbe = {
      endpoint: '/status',
      ok: statusRes.ok,
      httpStatus: statusRes.httpStatus,
      responseText: statusRes.ok ? statusRes.responseText.trim() : null,
      latencyMs: statusRes.latencyMs,
      opaque: statusRes.opaque,
      error: statusRes.error,
      errorCode: statusRes.errorCode,
    };

    const opaque = rootRes.opaque || statusRes.opaque;

    if (!statusRes.ok) {
      const errorMsg = statusRes.error ?? 'GET / responded, but GET /status failed';
      this.emit({
        status: 'error',
        esp32Online: false,
        httpReachable: false,
        connectionLost: true,
        lastHealthError: errorMsg,
        statusMessage: errorMsg,
        verification: {
          root: rootProbe,
          status: statusProbe,
          verifiedAt: Date.now(),
          opaqueResponse: opaque,
          note: errorMsg,
        },
      });
      return;
    }

    const now = Date.now();
    this.activeAbortController = null;
    this.onConnectedCb(false);

    this.emit({
      status: 'connected',
      manuallyDisconnected: false,
      esp32Online: true,
      httpReachable: !opaque,
      connectionLost: false,
      connectedSince: now,
      lastSuccessfulCommunicationAt: now,
      healthCheckCount: 1,
      consecutiveHealthFailures: 0,
      reconnectAttempts: 0,
      nextRetryDelayMs: null,
      lastHealthError: null,
      statusMessage: opaque
        ? `Connected to ${cleanIp} via no-cors (opaque — HTTP status unreadable).`
        : `ESP32 ONLINE (${cleanIp}) — GET / & GET /status verified.`,
      verification: {
        root: rootProbe,
        status: statusProbe,
        verifiedAt: now,
        opaqueResponse: opaque,
        note: opaque
          ? 'No-CORS mode: packets sent, but HTTP 200 status and body are opaque/unverified.'
          : 'GET / and GET /status returned HTTP 200. Physical wheel motion remains unverified without sensors.',
      },
    });

    this.scheduleNextHealthCheck(this.healthIntervalMs);
  }

  /**
   * User-initiated manual disconnect. Disables auto-reconnect, sends STOP if reachable, clears timers.
   */
  public async disconnect(): Promise<void> {
    this.connectSessionNonce += 1;
    const wasReachable =
      this.snapshot.status === 'connected' || this.snapshot.status === 'reconnecting';

    this.clearAllTimers();
    this.abortActiveRequest();

    // Mark manually disconnected immediately so no background handler can trigger reconnect
    this.emit({
      manuallyDisconnected: true,
      nextRetryDelayMs: null,
      reconnectAttempts: 0,
    });

    if (wasReachable) {
      await this.stopBeforeDisconnectFn(this.config);
    }

    this.onDisconnectedOrLostCb('Manually disconnected');

    this.emit({
      status: 'disconnected',
      manuallyDisconnected: true,
      esp32Online: false,
      httpReachable: false,
      connectionLost: false,
      connectedSince: null,
      consecutiveHealthFailures: 0,
      reconnectAttempts: 0,
      nextRetryDelayMs: null,
      statusMessage: 'MANUALLY DISCONNECTED — Auto-reconnect disabled. Motors commanded to STOP.',
    });
  }

  /**
   * Called by MotorController when consecutive movement commands fail.
   */
  public notifyCommandLinkDegraded(reason: string) {
    if (!this.active || this.snapshot.manuallyDisconnected) return;
    if (this.snapshot.status === 'connected') {
      this.enterReconnecting(`Command link degraded: ${reason}`);
    }
  }

  /**
   * Updates lastSuccessfulCommunicationAt whenever a movement HTTP 200 arrives.
   */
  public notifyCommandSuccess(timestamp: number) {
    if (!this.active || this.snapshot.status !== 'connected') return;
    this.emit({
      lastSuccessfulCommunicationAt: timestamp,
      consecutiveHealthFailures: 0,
      lastHealthError: null,
    });
  }

  private clearHealthTimer() {
    if (this.healthTimer !== null) {
      clearTimeout(this.healthTimer);
      this.healthTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearAllTimers() {
    this.clearHealthTimer();
    this.clearReconnectTimer();
  }

  private abortActiveRequest() {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
  }

  private scheduleNextHealthCheck(delayMs: number) {
    this.clearHealthTimer();
    if (
      !this.active ||
      this.snapshot.manuallyDisconnected ||
      this.snapshot.status !== 'connected'
    ) {
      return;
    }

    this.healthTimer = setTimeout(() => {
      this.healthTimer = null;
      void this.runHealthCheck();
    }, delayMs);
  }

  private async runHealthCheck(): Promise<void> {
    if (
      !this.active ||
      this.snapshot.manuallyDisconnected ||
      this.snapshot.status !== 'connected' ||
      this.healthInFlight
    ) {
      return;
    }

    // Never fire GET /status on top of an active movement heartbeat against single-client ESP32 WebServer.
    if (this.isMovementBusy?.()) {
      this.scheduleNextHealthCheck(500);
      return;
    }

    const lastSuccess = this.snapshot.lastSuccessfulCommunicationAt;
    if (lastSuccess !== null) {
      const elapsedSinceSuccess = Date.now() - lastSuccess;
      if (elapsedSinceSuccess < this.healthIntervalMs && this.snapshot.consecutiveHealthFailures === 0) {
        this.scheduleNextHealthCheck(this.healthIntervalMs - elapsedSinceSuccess);
        return;
      }
    }

    this.healthInFlight = true;
    const sessionNonce = this.connectSessionNonce;
    const controller = new AbortController();
    this.activeAbortController = controller;

    try {
      const result = await this.probeStatusFn(this.config, controller.signal);

      if (
        !this.active ||
        sessionNonce !== this.connectSessionNonce ||
        this.snapshot.manuallyDisconnected ||
        this.snapshot.status !== 'connected' ||
        controller.signal.aborted
      ) {
        return;
      }

      if (result.ok) {
        const now = Date.now();
        this.emit({
          esp32Online: true,
          httpReachable: !result.opaque,
          connectionLost: false,
          lastSuccessfulCommunicationAt: now,
          healthCheckCount: this.snapshot.healthCheckCount + 1,
          consecutiveHealthFailures: 0,
          lastHealthError: null,
          verification: {
            ...this.snapshot.verification,
            status: {
              endpoint: '/status',
              ok: true,
              httpStatus: result.httpStatus,
              responseText: result.responseText.trim(),
              latencyMs: result.latencyMs,
              opaque: result.opaque,
            },
            verifiedAt: now,
          },
        });
        this.scheduleNextHealthCheck(this.healthIntervalMs);
        return;
      }

      // 1st failure: transient HTTP blip — do not drop connection immediately, confirm after 1s
      const failures = this.snapshot.consecutiveHealthFailures + 1;
      const errMsg = result.error ?? 'Health check GET /status failed';
      if (failures === 1) {
        this.emit({
          consecutiveHealthFailures: failures,
          lastHealthError: errMsg,
        });
        this.scheduleNextHealthCheck(this.healthConfirmDelayMs);
        return;
      }

      // 2nd consecutive health failure: log failure and transition to RECONNECTING
      const failLogId = this.onLogProbe?.('/status', 'start', 0) ?? -1;
      if (failLogId !== -1) {
        this.onLogProbe?.('/status', 'finish', failLogId, result);
      }
      this.enterReconnecting(errMsg);
    } finally {
      this.healthInFlight = false;
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  private enterReconnecting(reason: string) {
    if (!this.active || this.snapshot.manuallyDisconnected) return;

    this.clearAllTimers();
    this.abortActiveRequest();
    this.onDisconnectedOrLostCb(reason);

    const delayMs = this.reconnectBaseDelayMs;
    this.emit({
      status: 'reconnecting',
      esp32Online: false,
      httpReachable: false,
      connectionLost: false,
      consecutiveHealthFailures: Math.max(this.snapshot.consecutiveHealthFailures, 2),
      reconnectAttempts: 0,
      nextRetryDelayMs: delayMs,
      lastHealthError: reason,
      statusMessage: `RECONNECTING — ${reason}. Retrying in ${Math.round(delayMs / 1000)}s...`,
    });

    this.scheduleReconnectAttempt(delayMs);
  }

  private scheduleReconnectAttempt(delayMs: number) {
    this.clearReconnectTimer();
    if (
      !this.active ||
      this.snapshot.manuallyDisconnected ||
      this.snapshot.status !== 'reconnecting'
    ) {
      return;
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.runReconnectAttempt();
    }, delayMs);
  }

  private async runReconnectAttempt(): Promise<void> {
    if (
      !this.active ||
      this.snapshot.manuallyDisconnected ||
      this.snapshot.status !== 'reconnecting' ||
      this.reconnectInFlight
    ) {
      return;
    }

    this.reconnectInFlight = true;
    const sessionNonce = this.connectSessionNonce;
    const attemptNum = this.snapshot.reconnectAttempts + 1;
    const controller = new AbortController();
    this.activeAbortController = controller;

    this.emit({
      reconnectAttempts: attemptNum,
      nextRetryDelayMs: null,
      statusMessage: `RECONNECTING (attempt #${attemptNum}) — Probing ${this.config.ipAddress}/status...`,
    });

    try {
      const result = await this.probeStatusFn(this.config, controller.signal);

      if (
        !this.active ||
        sessionNonce !== this.connectSessionNonce ||
        this.snapshot.manuallyDisconnected ||
        this.snapshot.status !== 'reconnecting' ||
        controller.signal.aborted
      ) {
        return;
      }

      if (result.ok) {
        const now = Date.now();
        const recoverLogId = this.onLogProbe?.('/status', 'start', 0) ?? -1;
        if (recoverLogId !== -1) {
          this.onLogProbe?.('/status', 'finish', recoverLogId, result);
        }

        // Restore connection cleanly while keeping vehicle strictly in STOP (never replay old commands)
        this.onConnectedCb(true);
        this.emit({
          status: 'connected',
          esp32Online: true,
          httpReachable: !result.opaque,
          connectionLost: false,
          connectedSince: this.snapshot.connectedSince ?? now,
          lastSuccessfulCommunicationAt: now,
          healthCheckCount: this.snapshot.healthCheckCount + 1,
          consecutiveHealthFailures: 0,
          reconnectAttempts: 0,
          nextRetryDelayMs: null,
          lastHealthError: null,
          statusMessage: `ESP32 ONLINE — Connection restored after ${attemptNum} attempt(s). Motors remain in STOP.`,
          verification: {
            ...this.snapshot.verification,
            status: {
              endpoint: '/status',
              ok: true,
              httpStatus: result.httpStatus,
              responseText: result.responseText.trim(),
              latencyMs: result.latencyMs,
              opaque: result.opaque,
            },
            verifiedAt: now,
          },
        });
        this.scheduleNextHealthCheck(this.healthIntervalMs);
        return;
      }

      const nextDelayMs = Math.min(
        this.reconnectBaseDelayMs * 2 ** Math.min(attemptNum, 5),
        this.reconnectMaxDelayMs,
      );
      const errMsg = result.error ?? 'ESP32 unreachable';
      const connectionLost = attemptNum >= 3;

      this.emit({
        esp32Online: false,
        httpReachable: false,
        connectionLost,
        nextRetryDelayMs: nextDelayMs,
        lastHealthError: errMsg,
        statusMessage: `${connectionLost ? 'CONNECTION LOST' : 'RECONNECTING'} (attempt #${attemptNum} failed: ${errMsg}). Next retry in ${(nextDelayMs / 1000).toFixed(1)}s...`,
      });

      this.scheduleReconnectAttempt(nextDelayMs);
    } finally {
      this.reconnectInFlight = false;
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }
}
