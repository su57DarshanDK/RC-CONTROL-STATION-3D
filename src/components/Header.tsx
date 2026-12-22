import {
  Activity,
  AlertOctagon,
  Cpu,
  Globe,
  Monitor,
  Moon,
  Navigation,
  Radio,
  Sun,
  Timer,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ThemePreference } from '../hooks/useTheme';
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
  themePreference: ThemePreference;
  onThemePreferenceChange: (pref: ThemePreference) => void;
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

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  title: string;
}> = [
  { id: 'light', label: 'Light', title: 'Light studio theme' },
  { id: 'dark', label: 'Dark', title: 'Dark charcoal engineering theme' },
  { id: 'system', label: 'Auto', title: 'Match operating system theme' },
];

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
  themePreference,
  onThemePreferenceChange,
  onTriggerEmergencyStop,
}: HeaderProps) {
  const { status, manuallyDisconnected, connectionLost } = connectionSnapshot;

  const statusMeta = (() => {
    if (status === 'connected') {
      return {
        label: 'ESP32 ONLINE',
        dotClass: 'bg-[#63A47D]',
        badgeClass: 'border-[#63A47D]/50 bg-[#32805B]/20 text-[#D8EFE2]',
        accentClass: 'text-[#8CD1AF]',
      };
    }
    if (status === 'connecting') {
      return {
        label: 'PROBING ESP32',
        dotClass: 'bg-[#D4A149]',
        badgeClass: 'border-[#D4A149]/50 bg-[#B88732]/20 text-[#F2DFBA]',
        accentClass: 'text-[#E3BE78]',
      };
    }
    if (status === 'reconnecting') {
      return {
        label: connectionLost ? 'CONNECTION LOST · RECONNECTING' : 'RECONNECTING',
        dotClass: 'bg-[#D4A149]',
        badgeClass: 'border-[#D4A149]/55 bg-[#B88732]/25 text-[#F2DFBA]',
        accentClass: 'text-[#E3BE78]',
      };
    }
    if (status === 'error') {
      return {
        label: 'CONNECTION LOST',
        dotClass: 'bg-[#DF746B]',
        badgeClass: 'border-[#DF746B]/55 bg-[#C7463D]/25 text-[#FAD6D3]',
        accentClass: 'text-[#F09A93]',
      };
    }
    return {
      label: manuallyDisconnected ? 'MANUALLY DISCONNECTED' : 'ESP32 STANDBY',
      dotClass: 'bg-[#73777B]',
      badgeClass: 'border-[var(--header-border)] bg-[var(--header-surface)] text-[var(--header-text-sub)]',
      accentClass: 'text-[var(--header-muted)]',
    };
  })();

  const effectiveCmd: MotorDirection =
    status === 'connected' && !emergencyStopped ? currentCommand : 's';

  const wifiOnEsp32 =
    windowsWifi?.ok && windowsWifi.ssid ? windowsWifi.ssid === ESP32_DEFAULTS.SSID : browserOnline;

  return (
    <header className="industrial-header-surface shrink-0 rounded-md border border-[var(--header-border)] bg-[var(--header-bg)] px-3.5 py-2 text-[var(--header-text)] transition-colors sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Branding */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--header-border)] bg-[var(--header-surface)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <Cpu className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-semibold tracking-[0.09em] text-[var(--header-text)] sm:text-[15px]">
                RC CONTROL STATION 3D
              </h1>
              <span className="hidden rounded border border-[var(--header-border)] bg-[var(--header-surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--header-text-sub)] sm:inline-block">
                ESP32-S3 · L298N · 7.4V
              </span>
            </div>
            <span className="hidden font-mono text-[9px] tracking-[0.12em] text-[var(--header-muted)] uppercase sm:block">
              4WD Differential Robotics Workbench
            </span>
          </div>
        </div>

        {/* Status Pills, Segmented Theme Toggle & Header E-Stop */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Wi-Fi SSID & Adapter */}
          <div
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] ${
              wifiOnEsp32
                ? 'border-[var(--header-border)] bg-[var(--header-surface)] text-[var(--header-text)]'
                : 'border-[#B88732]/60 bg-[#B88732]/20 text-[#F2DFBA]'
            }`}
          >
            {browserOnline ? (
              <Wifi className="h-3.5 w-3.5 text-[#63A47D]" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-[#D4A149]" />
            )}
            <span className="font-mono font-semibold tracking-tight">
              {windowsWifi?.ok && windowsWifi.ssid
                ? `WIFI: ${windowsWifi.ssid}`
                : browserOnline
                  ? 'WIFI CONNECTED'
                  : 'WIFI OFF'}
            </span>
          </div>

          {/* ESP32 IP + Active Transport */}
          <div className="hidden items-center gap-1.5 rounded border border-[var(--header-border)] bg-[var(--header-surface)] px-2.5 py-1 font-mono text-[11px] tabular-nums text-[var(--header-text-sub)] md:flex">
            <Globe className="h-3.5 w-3.5 text-[var(--header-muted)]" />
            <span>{ipAddress}</span>
            <span className="text-[var(--header-border)]">|</span>
            <span className="font-semibold text-[var(--accent)]">
              {TRANSPORT_LABEL[transportMode]}
            </span>
          </div>

          {/* Current Command */}
          <div
            data-testid="header-current-command"
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums ${
              effectiveCmd === 's'
                ? 'border-[var(--header-border)] bg-[var(--header-surface)] text-[var(--header-text-sub)]'
                : 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--header-text)]'
            }`}
          >
            <Navigation
              className={`h-3 w-3 ${
                effectiveCmd === 's' ? 'text-[var(--header-muted)]' : 'text-[var(--accent)]'
              }`}
            />
            <span>{DIRECTION_LABELS[effectiveCmd]}</span>
            <span className="hidden text-[10px] font-normal text-[var(--header-muted)] sm:inline">
              {COMMAND_ENDPOINTS[effectiveCmd]}
            </span>
          </div>

          {/* ESP32 Link Status + Session Duration */}
          <div
            data-testid="header-esp32-status"
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium tabular-nums ${statusMeta.badgeClass}`}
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
              <span
                className={`hidden items-center gap-1 border-l border-current/25 pl-1.5 font-mono text-[10px] sm:flex ${statusMeta.accentClass}`}
              >
                <Activity className="h-3 w-3" />
                {lastLatencyMs} ms
              </span>
            )}
          </div>

          {/* Segmented Theme Switch (Light / Dark / Auto) */}
          <div
            role="group"
            aria-label="Theme selection"
            data-testid="theme-switcher"
            className="inline-flex items-center rounded border border-[var(--header-border)] bg-[var(--header-surface)] p-0.5"
          >
            {THEME_OPTIONS.map((opt) => {
              const active = themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`theme-option-${opt.id}`}
                  aria-pressed={active}
                  title={opt.title}
                  onClick={() => onThemePreferenceChange(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--accent)] text-[#FFFFFF]'
                      : 'text-[var(--header-muted)] hover:text-[var(--header-text)]'
                  }`}
                >
                  {opt.id === 'light' ? (
                    <Sun className="h-3 w-3" />
                  ) : opt.id === 'dark' ? (
                    <Moon className="h-3 w-3" />
                  ) : (
                    <Monitor className="h-3 w-3" />
                  )}
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Header Emergency Stop */}
          <button
            type="button"
            data-testid="header-estop-button"
            onClick={onTriggerEmergencyStop}
            className={`flex items-center gap-1.5 rounded border px-3 py-1.5 text-[11px] font-bold tracking-wider uppercase transition-colors active:translate-y-px ${
              emergencyStopped
                ? 'border-[#8D2C25] bg-[#9E322A] text-[#FFFFFF] ring-2 ring-[#FFFFFF]/35'
                : 'border-[#A83830] bg-[#C7463D] text-[#FFFFFF] hover:bg-[#B23B33]'
            }`}
          >
            {emergencyStopped ? (
              <>
                <AlertOctagon className="h-3.5 w-3.5" />
                E-STOP LATCHED
              </>
            ) : (
              <>
                <Radio className="h-3.5 w-3.5" />
                E-STOP
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
