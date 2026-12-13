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
    <footer className="glass-panel shrink-0 rounded-2xl px-3 py-2 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
        {/* Wi-Fi Status */}
        <div className="flex items-center gap-1.5">
          <Wifi className={`h-3.5 w-3.5 ${browserOnline ? 'text-cyan-400' : 'text-amber-400'}`} />
          <span className="text-slate-400">WI-FI:</span>
          <span className="font-semibold text-slate-100">
            {windowsWifi?.ok && windowsWifi.ssid
              ? `${windowsWifi.ssid}${windowsWifi.signal ? ` (${windowsWifi.signal})` : ''}`
              : `${ESP32_DEFAULTS.SSID} (${browserOnline ? 'UP' : 'OFFLINE'})`}
          </span>
          <span className="text-slate-600">·</span>
          <span
            className={
              connectionSnapshot.status === 'connected'
                ? 'font-semibold text-emerald-300'
                : connectionSnapshot.status === 'reconnecting'
                  ? 'font-semibold text-amber-300'
                  : 'text-slate-300'
            }
          >
            {statusText}
          </span>
        </div>

        {/* Connection Duration */}
        <div className="flex items-center gap-1.5">
          <Timer className="h-3.5 w-3.5 text-cyan-400" />
          <span className="text-slate-400">UPTIME:</span>
          <span className="font-semibold text-cyan-200">
            {connectionSnapshot.connectedSince !== null
              ? formatDuration(connectedDurationSec)
              : '00:00:00'}
          </span>
        </div>

        {/* HTTP Latency */}
        <div className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          <span className="text-slate-400">RTT:</span>
          <span className="font-semibold text-cyan-200">
            {snapshot.lastLatencyMs !== null ? `${snapshot.lastLatencyMs}ms` : '—'}
          </span>
          <span className="text-slate-500">
            (AVG {snapshot.avgLatencyMs !== null ? `${snapshot.avgLatencyMs}ms` : '—'})
          </span>
        </div>

        {/* Scheduler Health */}
        <div className="flex items-center gap-1.5">
          <Cpu className="h-3.5 w-3.5 text-cyan-400" />
          <span className="text-slate-400">SCHEDULER:</span>
          <span
            data-testid="scheduler-state-value"
            className={`font-semibold ${
              snapshot.schedulerState === 'HALTED' ? 'text-rose-300' : 'text-emerald-300'
            }`}
          >
            {snapshot.schedulerState}
          </span>
        </div>

        {/* Keepalive State */}
        <div className="flex items-center gap-1.5">
          <Radio
            className={`h-3.5 w-3.5 ${
              snapshot.keepAliveStatus === 'ACTIVE' ? 'animate-pulse text-cyan-300' : 'text-slate-500'
            }`}
          />
          <span className="text-slate-400">HEARTBEAT:</span>
          <span
            className={`font-semibold ${
              snapshot.keepAliveStatus === 'ACTIVE' ? 'text-cyan-200' : 'text-slate-300'
            }`}
          >
            {snapshot.keepAliveStatus}
          </span>
          <span className="text-slate-500">
            ({snapshot.effectiveHeartbeatMs}/{ESP32_DEFAULTS.FIRMWARE_TIMEOUT_MS}ms · miss{' '}
            {snapshot.missedHeartbeatCount})
          </span>
        </div>

        {/* Last Successful Communication & Command */}
        <div className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-cyan-400" />
          <span className="text-slate-400">LAST OK:</span>
          <span className="text-slate-200">
            {lastSuccessTs ? new Date(lastSuccessTs).toLocaleTimeString() : '—'}
          </span>
          <span className="text-slate-600">|</span>
          <span data-testid="current-command-value" className="font-bold text-white">
            {commandLabel}
          </span>
          <span className="text-cyan-300">{commandEndpoint}</span>
        </div>
      </div>

      {(snapshot.delayedAckWarning || snapshot.lastError) && (
        <div
          className={`mt-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px] ${
            snapshot.lastError
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
          }`}
        >
          {snapshot.lastError ?? snapshot.delayedAckWarning}
        </div>
      )}
    </footer>
  );
}
