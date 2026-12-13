export type MotorDirection = 'f' | 'b' | 'l' | 'r' | 's';

export type DirectionLabel = 'FORWARD' | 'BACKWARD' | 'LEFT' | 'RIGHT' | 'STOP';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type TransportMode = 'proxy' | 'direct-cors' | 'direct-no-cors';

export type CommandPipelineStatus =
  | 'QUEUED'
  | 'DISPATCHING'
  | 'HTTP ACKNOWLEDGED'
  | 'FAILED'
  | 'CANCELLED';

export type TransmissionStatus = 'idle' | 'queued' | 'sending' | 'success' | 'timeout' | 'error' | 'blocked';

export type SchedulerState = 'IDLE' | 'QUEUED' | 'DISPATCHING' | 'KEEPALIVE' | 'HALTED';

export type KeepAliveStatus = 'STOPPED' | 'ACTIVE' | 'WAITING_ACK';

export type CommandSource =
  | 'idle'
  | 'joystick'
  | 'dpad'
  | 'keyboard'
  | 'keepalive'
  | 'safety'
  | 'estop'
  | 'probe'
  | 'system';

export type CameraPreset = 'threeQuarter' | 'front' | 'rear' | 'left' | 'right' | 'top';

export type WheelDriveState = 'forward' | 'reverse' | 'stop';

export interface Esp32ConnectionConfig {
  ipAddress: string;
  transportMode: TransportMode;
  connectionTimeoutMs: number;
  commandTimeoutMs: number;
}

export interface EndpointProbeResult {
  endpoint: string;
  ok: boolean | null;
  httpStatus: number | null;
  responseText: string | null;
  latencyMs: number | null;
  opaque: boolean;
  error?: string;
  errorCode?: string;
}

export interface EndpointVerification {
  root: EndpointProbeResult;
  status: EndpointProbeResult;
  verifiedAt: number | null;
  opaqueResponse: boolean;
  note: string;
}

export interface Esp32CommandResult {
  ok: boolean;
  httpStatus: number | null;
  responseText: string;
  latencyMs: number | null;
  opaque: boolean;
  aborted: boolean;
  timedOut: boolean;
  errorCode?: string;
  error?: string;
}

export interface CommandLogEntry {
  commandId: number;
  direction: MotorDirection | null;
  label: string;
  method: 'GET';
  endpoint: string;
  source: CommandSource;
  status: CommandPipelineStatus;
  httpStatus: number | null;
  responseText: string;
  latencyMs: number | null;
  timestamp: number;
  opaque?: boolean;
  errorCode?: string;
  error?: string;
  cancellationReason?: string;
  heartbeatIntervalMs?: number | null;
  schedulerState?: SchedulerState;
  delayedAck?: boolean;
}

export interface MotorControllerSnapshot {
  currentCommand: MotorDirection;
  pendingCommand: MotorDirection | null;
  activeSource: CommandSource;
  emergencyStopped: boolean;
  transmissionStatus: TransmissionStatus;
  schedulerState: SchedulerState;
  keepAliveStatus: KeepAliveStatus;
  isKeepAliveActive: boolean;
  effectiveHeartbeatMs: number;
  missedHeartbeatCount: number;
  delayedAckWarning: string | null;
  lastDispatchedCommand: MotorDirection | null;
  lastHttpEndpoint: string | null;
  lastSuccessfulResponse: string | null;
  lastHttpStatus: number | null;
  lastResponseOpaque: boolean;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastCommunicationAt: number | null;
  lastSuccessAt: number | null;
  lastError: string | null;
  successfulRequestCount: number;
  failedRequestCount: number;
  consecutiveFailures: number;
  latestCommandId: number;
  commandLogs: CommandLogEntry[];
}

export interface JoystickState {
  x: number;
  y: number;
  magnitude: number;
  angleDeg: number;
  active: boolean;
  direction: MotorDirection;
}

export interface VehicleAnimationTelemetry {
  commandedDirection: MotorDirection;
  positionX: number;
  positionZ: number;
  headingDeg: number;
  leftWheelState: WheelDriveState;
  rightWheelState: WheelDriveState;
  isMoving: boolean;
}

export interface WindowsWifiDiagnostics {
  ok: boolean;
  supported: boolean;
  state?: string | null;
  ssid?: string | null;
  signal?: string | null;
  rssi?: string | null;
  channel?: string | null;
  error?: string;
}

export interface ConnectionManagerSnapshot {
  status: ConnectionStatus;
  manuallyDisconnected: boolean;
  esp32Online: boolean;
  httpReachable: boolean;
  connectionLost: boolean;
  connectedSince: number | null;
  lastSuccessfulCommunicationAt: number | null;
  healthCheckCount: number;
  consecutiveHealthFailures: number;
  reconnectAttempts: number;
  nextRetryDelayMs: number | null;
  statusMessage: string;
  lastHealthError: string | null;
  verification: EndpointVerification;
}

export const COMMAND_ENDPOINTS: Record<MotorDirection, string> = {
  f: '/cmd?m=f',
  b: '/cmd?m=b',
  l: '/cmd?m=l',
  r: '/cmd?m=r',
  s: '/cmd?m=s',
};

export const DIRECTION_LABELS: Record<MotorDirection, DirectionLabel> = {
  f: 'FORWARD',
  b: 'BACKWARD',
  l: 'LEFT',
  r: 'RIGHT',
  s: 'STOP',
};

export const ESP32_DEFAULTS = {
  SSID: 'RC_CAR_ESP32',
  IP: '192.168.4.1',
  FIRMWARE_TIMEOUT_MS: 700,
  FIRMWARE_PWM_VALUE: 150,
  FIRMWARE_PWM_MAX: 255,
  KEEPALIVE_INTERVAL_MS: 220,
  MIN_KEEPALIVE_GAP_MS: 50,
  DELAYED_ACK_THRESHOLD_MS: 350,
  MOVEMENT_STALL_RECOVERY_MS: 480,
  CONNECTION_TIMEOUT_MS: 3000,
  COMMAND_TIMEOUT_MS: 2000,
  HEALTH_CHECK_INTERVAL_MS: 5000,
  HEALTH_CONFIRM_DELAY_MS: 1000,
  RECONNECT_BASE_DELAY_MS: 1000,
  RECONNECT_MAX_DELAY_MS: 15000,
  MAX_HISTORY_ENTRIES: 50,
  DEFAULT_DEAD_ZONE: 0.15,
  DEFAULT_HYSTERESIS_DEG: 4,
} as const;

export const KEY_TO_DIRECTION: Record<string, MotorDirection> = {
  ArrowUp: 'f',
  KeyW: 'f',
  ArrowDown: 'b',
  KeyS: 'b',
  ArrowLeft: 'l',
  KeyA: 'l',
  ArrowRight: 'r',
  KeyD: 'r',
};

export function resolveKeyboardAction(
  code: string,
  disabled: boolean,
): { type: 'estop' } | { type: 'move'; direction: MotorDirection } | null {
  if (code === 'Space' || code === 'Escape') {
    return { type: 'estop' };
  }
  if (disabled) return null;
  const direction = KEY_TO_DIRECTION[code];
  return direction ? { type: 'move', direction } : null;
}
