import { Activity, Clock, Cpu, Radio, Timer, Wifi } from 'lucide-react';
import {
  COMMAND_ENDPOINTS,
  DIRECTION_LABELS,
  ESP32_DEFAULTS,
  type ConnectionManagerSnapshot,
  type MotorControllerSnapshot,
  type WindowsWifiDiagnostics,
} from '../types/controller';

interface VehicleStatusProps {
  connectionSnapshot: ConnectionManagerSnapshot;
  connectedDurationSec: number;
  browserOnline: boolean;
  windowsWifi: WindowsWifiDiagnostics | null;
  snapshot: MotorControllerSnapshot;
}

function formatDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function VehicleStatus({
  connectionSnapshot,
  connectedDurationSec,
  browserOnline,
  windowsWifi,
  snapshot,
}: VehicleStatusProps) {
  const commandLabel = DIRECTION_LABELS[snapshot.currentCommand];
  const commandEndpoint = COMMAND_ENDPOINTS[snapshot.currentCommand];
  const lastSuccessTs =
    connectionSnapshot.lastSuccessfulCommunicationAt ?? snapshot.lastSuccessAt;

  const statusText =
    connectionSnapshot.status === 'connected'
      ? 'ESP32 ONLINE'
      : connectionSnapshot.status === 'reconnecting'
        ? connectionSnapshot.connectionLost
          ? 'CONNECTION LOST · RECONNECTING'
          : 'RECONNECTING'
        : connectionSnapshot.manuallyDisconnected
          ? 'MANUALLY DISCONNECTED'
          : connectionSnapshot.status === 'error'
            ? 'CONNECTION LOST'
            : 'STANDBY';

  return (
    <footer className="glass-panel shrink-0 rounded-md px-3 py-1.5 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
        {/* Wi-Fi Status */}
        <div className="flex items-center gap-1.5">
          <Wifi
            className={`h-3.5 w-3.5 ${
              browserOnline ? 'text-[var(--status-success)]' : 'text-[var(--status-warning)]'
            }`}
          />
          <span className="text-[var(--text-secondary)]">WI-FI:</span>
          <span className="font-semibold text-[var(--text-primary)]">
            {windowsWifi?.ok && windowsWifi.ssid
              ? `${windowsWifi.ssid}${windowsWifi.signal ? ` (${windowsWifi.signal})` : ''}`
              : `${ESP32_DEFAULTS.SSID} (${browserOnline ? 'UP' : 'OFFLINE'})`}
          </span>
          <span className="text-[var(--border-hairline)]">|</span>
          <span
            className={
              connectionSnapshot.status === 'connected'
                ? 'font-semibold text-[var(--status-success-text)]'
                : connectionSnapshot.status === 'reconnecting'
                  ? 'font-semibold text-[var(--status-warning-text)]'
                  : 'font-medium text-[var(--text-secondary)]'
            }
          >
            {statusText}
          </span>
        </div>

        {/* Connection Duration */}
        <div className="flex items-center gap-1.5">
          <Timer className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="text-[var(--text-secondary)]">UPTIME:</span>
          <span className="font-semibold text-[var(--text-primary)]">
            {connectionSnapshot.connectedSince !== null
              ? formatDuration(connectedDurationSec)
              : '00:00:00'}
          </span>
        </div>

        {/* HTTP Latency */}
        <div className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="text-[var(--text-secondary)]">RTT:</span>
          <span className="font-semibold text-[var(--text-primary)]">
            {snapshot.lastLatencyMs !== null ? `${snapshot.lastLatencyMs}ms` : '—'}
          </span>
          <span className="text-[var(--text-secondary)]">
            (AVG {snapshot.avgLatencyMs !== null ? `${snapshot.avgLatencyMs}ms` : '—'})
          </span>
        </div>

        {/* Scheduler Health */}
        <div className="flex items-center gap-1.5">
          <Cpu className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="text-[var(--text-secondary)]">SCHEDULER:</span>
          <span
            data-testid="scheduler-state-value"
            className={`font-semibold ${
              snapshot.schedulerState === 'HALTED'
                ? 'text-[var(--status-error-text)]'
                : 'text-[var(--status-success-text)]'
            }`}
          >
            {snapshot.schedulerState}
          </span>
        </div>

        {/* Keepalive State */}
        <div className="flex items-center gap-1.5">
          <Radio
            className={`h-3.5 w-3.5 ${
              snapshot.keepAliveStatus === 'ACTIVE'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)]'
            }`}
          />
          <span className="text-[var(--text-secondary)]">HEARTBEAT:</span>
          <span
            className={`font-semibold ${
              snapshot.keepAliveStatus === 'ACTIVE'
                ? 'text-[var(--accent-text)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {snapshot.keepAliveStatus}
          </span>
          <span className="text-[var(--text-secondary)]">
            ({snapshot.effectiveHeartbeatMs}/{ESP32_DEFAULTS.FIRMWARE_TIMEOUT_MS}ms · miss{' '}
            {snapshot.missedHeartbeatCount})
          </span>
        </div>

        {/* Last Successful Communication & Command */}
        <div className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="text-[var(--text-secondary)]">LAST OK:</span>
          <span className="text-[var(--text-primary)]">
            {lastSuccessTs ? new Date(lastSuccessTs).toLocaleTimeString() : '—'}
          </span>
          <span className="text-[var(--border-hairline)]">|</span>
          <span data-testid="current-command-value" className="font-bold text-[var(--text-primary)]">
            {commandLabel}
          </span>
          <span className="font-medium text-[var(--accent-text)]">{commandEndpoint}</span>
        </div>
      </div>

      {(snapshot.delayedAckWarning || snapshot.lastError) && (
        <div
          className={`mt-1.5 rounded border px-2.5 py-1 font-mono text-[10px] ${
            snapshot.lastError
              ? 'border-[var(--status-error-border)] bg-[var(--status-error-tint)] text-[var(--status-error-text)]'
              : 'border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] text-[var(--status-warning-text)]'
          }`}
        >
          {snapshot.lastError ?? snapshot.delayedAckWarning}
        </div>
      )}
    </footer>
  );
}
