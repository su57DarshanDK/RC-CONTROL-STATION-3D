import { Activity, AlertOctagon, Cpu, Globe, Navigation, Radio, Timer, Wifi, WifiOff } from 'lucide-react';
import {
  COMMAND_ENDPOINTS,
  DIRECTION_LABELS,
  ESP32_DEFAULTS,
  type ConnectionManagerSnapshot,
  type MotorDirection,
  type TransportMode,
  type WindowsWifiDiagnostics,
} from '../types/controller';

interface HeaderProps {
  connectionSnapshot: ConnectionManagerSnapshot;
  connectedDurationSec: number;
  browserOnline: boolean;
  windowsWifi: WindowsWifiDiagnostics | null;
  emergencyStopped: boolean;
  currentCommand: MotorDirection;
  lastLatencyMs: number | null;
  ipAddress: string;
  transportMode: TransportMode;
  onTriggerEmergencyStop: () => void;
}

function formatDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

const TRANSPORT_LABEL: Record<TransportMode, string> = {
  proxy: 'VITE PROXY',
  'direct-cors': 'DIRECT CORS',
  'direct-no-cors': 'NO-CORS',
};

export function Header({
  connectionSnapshot,
  connectedDurationSec,
  browserOnline,
  windowsWifi,
  emergencyStopped,
  currentCommand,
  lastLatencyMs,
  ipAddress,
  transportMode,
  onTriggerEmergencyStop,
}: HeaderProps) {
  const { status, manuallyDisconnected, connectionLost } = connectionSnapshot;

  const statusMeta = (() => {
    if (status === 'connected') {
      return {
        label: 'ESP32 ONLINE',
        dotClass: 'bg-emerald-400 shadow-[0_0_8px_#34d399]',
        badgeClass: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
      };
    }
    if (status === 'connecting') {
      return {
        label: 'PROBING ESP32',
        dotClass: 'bg-cyan-400 animate-pulse shadow-[0_0_8px_#22d3ee]',
        badgeClass: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200',
      };
    }
    if (status === 'reconnecting') {
      return {
        label: connectionLost ? 'CONNECTION LOST · RECONNECTING' : 'RECONNECTING',
        dotClass: 'bg-amber-400 animate-ping shadow-[0_0_8px_#fbbf24]',
        badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
      };
    }
    if (status === 'error') {
      return {
        label: 'CONNECTION LOST',
        dotClass: 'bg-rose-400 shadow-[0_0_8px_#fb7185]',
        badgeClass: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
      };
    }
    return {
      label: manuallyDisconnected ? 'MANUALLY DISCONNECTED' : 'ESP32 STANDBY',
      dotClass: 'bg-slate-400',
      badgeClass: 'border-slate-500/30 bg-slate-800/60 text-slate-300',
    };
  })();

  const effectiveCmd: MotorDirection =
    status === 'connected' && !emergencyStopped ? currentCommand : 's';

  const wifiOnEsp32 =
    windowsWifi?.ok && windowsWifi.ssid ? windowsWifi.ssid === ESP32_DEFAULTS.SSID : browserOnline;

  return (
    <header className="glass-panel shrink-0 rounded-2xl px-3.5 py-2 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Branding */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-gradient-to-br from-cyan-500/25 to-blue-600/30 shadow-[0_0_20px_rgba(34,211,238,0.22)]">
            <Cpu className="h-4 w-4 text-cyan-300" />
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-sm font-bold tracking-[0.14em] text-white sm:text-base">
              RC CONTROL STATION 3D
            </h1>
            <span className="hidden rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 sm:inline-block">
              ESP32-S3 · L298N
            </span>
          </div>
        </div>

        {/* Status Pills & Header E-Stop */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Wi-Fi SSID & Adapter */}
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
              wifiOnEsp32
                ? 'border-blue-400/25 bg-blue-500/10 text-blue-200'
                : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
            }`}
          >
            {browserOnline ? (
              <Wifi className="h-3.5 w-3.5 text-cyan-300" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-300" />
            )}
            <span className="font-mono font-semibold text-white">
              {windowsWifi?.ok && windowsWifi.ssid
                ? `WIFI: ${windowsWifi.ssid}`
                : browserOnline
                  ? `WIFI CONNECTED`
                  : 'WIFI OFF'}
            </span>
          </div>

          {/* ESP32 IP + Active Transport */}
          <div className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/75 px-2.5 py-1 font-mono text-[11px] text-slate-200 md:flex">
            <Globe className="h-3.5 w-3.5 text-cyan-400" />
            <span>{ipAddress}</span>
            <span className="text-slate-600">|</span>
            <span className="text-cyan-300">{TRANSPORT_LABEL[transportMode]}</span>
          </div>

          {/* Current Command */}
          <div
            data-testid="header-current-command"
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              effectiveCmd === 's'
                ? 'border-slate-700 bg-slate-900/80 text-slate-300'
                : 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
            }`}
          >
            <Navigation className="h-3 w-3 text-cyan-300" />
            <span>{DIRECTION_LABELS[effectiveCmd]}</span>
            <span className="hidden text-[10px] text-slate-400 sm:inline">
              {COMMAND_ENDPOINTS[effectiveCmd]}
            </span>
          </div>

          {/* ESP32 Link Status + Session Duration */}
          <div
            data-testid="header-esp32-status"
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${statusMeta.badgeClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
            <span>{statusMeta.label}</span>
            {connectionSnapshot.connectedSince !== null && (
              <span className="ml-0.5 flex items-center gap-1 border-l border-current/25 pl-1.5 font-mono text-[10px]">
                <Timer className="h-3 w-3" />
                {formatDuration(connectedDurationSec)}
              </span>
            )}
            {status === 'connected' && lastLatencyMs !== null && (
              <span className="hidden items-center gap-1 border-l border-emerald-400/25 pl-1.5 font-mono text-[10px] text-emerald-200 sm:flex">
                <Activity className="h-3 w-3" />
                {lastLatencyMs}ms
              </span>
            )}
          </div>

          {/* Header Emergency Stop */}
          <button
            type="button"
            data-testid="header-estop-button"
            onClick={onTriggerEmergencyStop}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-bold tracking-wider uppercase transition-all active:scale-95 ${
              emergencyStopped
                ? 'animate-pulse border-red-400 bg-red-600 text-white shadow-[0_0_20px_rgba(239,68,68,0.65)]'
                : 'border-red-500/50 bg-red-600/20 text-red-200 hover:border-red-400 hover:bg-red-600/35 hover:text-white'
            }`}
          >
            {emergencyStopped ? (
              <>
                <AlertOctagon className="h-3.5 w-3.5" />
                E-STOP LATCHED
              </>
            ) : (
              <>
                <Radio className="h-3.5 w-3.5 text-red-400" />
                E-STOP
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
