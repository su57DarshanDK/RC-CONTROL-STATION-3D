import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Link2Off,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wifi,
  XCircle,
} from 'lucide-react';
import {
  ESP32_DEFAULTS,
  type ConnectionManagerSnapshot,
  type MotorControllerSnapshot,
  type TransportMode,
  type WindowsWifiDiagnostics,
} from '../types/controller';

interface ConnectionPanelProps {
  ipAddress: string;
  onIpAddressChange: (value: string) => void;
  transportMode: TransportMode;
  onTransportModeChange: (mode: TransportMode) => void;
  connectionTimeoutMs: number;
  onConnectionTimeoutChange: (ms: number) => void;
  commandTimeoutMs: number;
  onCommandTimeoutChange: (ms: number) => void;
  transportNotice: string | null;
  proxyAvailable: boolean | null;
  browserOnline: boolean;
  windowsWifi: WindowsWifiDiagnostics | null;
  onRefreshWifiDiagnostics: () => void;
  connectionSnapshot: ConnectionManagerSnapshot;
  connectedDurationSec: number;
  snapshot: MotorControllerSnapshot;
  onConnect: () => void;
  onDisconnect: () => void;
}

function formatDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function ConnectionPanel({
  ipAddress,
  onIpAddressChange,
  transportMode,
  onTransportModeChange,
  connectionTimeoutMs,
  onConnectionTimeoutChange,
  commandTimeoutMs,
  onCommandTimeoutChange,
  transportNotice,
  proxyAvailable,
  browserOnline,
  windowsWifi,
  onRefreshWifiDiagnostics,
  connectionSnapshot,
  connectedDurationSec,
  snapshot,
  onConnect,
  onDisconnect,
}: ConnectionPanelProps) {
  const {
    status,
    manuallyDisconnected,
    esp32Online,
    httpReachable,
    connectionLost,
    connectedSince,
    lastSuccessfulCommunicationAt,
    healthCheckCount,
    reconnectAttempts,
    nextRetryDelayMs,
    statusMessage,
    verification,
  } = connectionSnapshot;

  const isConnecting = status === 'connecting';
  const isConnected = status === 'connected';
  const isReconnecting = status === 'reconnecting';
  const canDisconnect = isConnected || isConnecting || isReconnecting;

  const badgeLabel =
    status === 'connected'
      ? 'ESP32 ONLINE'
      : status === 'reconnecting'
        ? connectionLost
          ? 'CONNECTION LOST · RECONNECTING'
          : 'RECONNECTING'
        : status === 'error'
          ? 'CONNECTION LOST'
          : manuallyDisconnected
            ? 'MANUALLY DISCONNECTED'
            : status === 'connecting'
              ? 'PROBING'
              : 'STANDBY';

  const wifiSsidMatches =
    windowsWifi?.ok && windowsWifi.ssid
      ? windowsWifi.ssid === ESP32_DEFAULTS.SSID
      : browserOnline;

  const wifiLabel = !browserOnline
    ? 'WIFI OFFLINE'
    : windowsWifi?.ok && windowsWifi.ssid
      ? wifiSsidMatches
        ? `WIFI CONNECTED (${windowsWifi.ssid}${windowsWifi.signal ? ` ${windowsWifi.signal}` : ''})`
        : `WIFI ON ${windowsWifi.ssid} (NOT ${ESP32_DEFAULTS.SSID})`
      : 'WIFI CONNECTED';

  const lastCommTime = lastSuccessfulCommunicationAt ?? snapshot.lastSuccessAt;

  return (
    <section className="glass-panel shrink-0 rounded-2xl p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
            <Wifi className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-bold tracking-wider text-white uppercase">
            Connection &amp; Diagnostics
          </h2>
        </div>

        <span
          data-testid="connection-status-badge"
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${
            isConnected
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
              : isReconnecting
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                : isConnecting
                  ? 'border-cyan-400/35 bg-cyan-500/15 text-cyan-300'
                  : status === 'error'
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                    : 'border-slate-600/50 bg-slate-800/70 text-slate-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isConnected
                ? 'bg-emerald-400'
                : isReconnecting
                  ? 'animate-ping bg-amber-400'
                  : isConnecting
                    ? 'animate-ping bg-cyan-400'
                    : status === 'error'
                      ? 'bg-rose-400'
                      : 'bg-slate-400'
            }`}
          />
          {badgeLabel}
        </span>
      </div>

      <div className="space-y-1.5">
        {/* IP & Transport Selector */}
        <div className="grid grid-cols-12 gap-1.5">
          <div className="col-span-5">
            <label htmlFor="esp32-ip-input" className="sr-only">
              ESP32 IP Address
            </label>
            <div className="relative">
              <input
                id="esp32-ip-input"
                type="text"
                value={ipAddress}
                disabled={isConnecting || isConnected || isReconnecting}
                onChange={(e) => onIpAddressChange(e.target.value)}
                placeholder="192.168.4.1"
                className="w-full rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 py-1.5 pr-6 font-mono text-[11px] text-cyan-100 outline-none focus:border-cyan-400/60 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => onIpAddressChange(ESP32_DEFAULTS.IP)}
                disabled={
                  isConnecting || isConnected || isReconnecting || ipAddress === ESP32_DEFAULTS.IP
                }
                title="Reset to 192.168.4.1"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300 disabled:opacity-30"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="col-span-7">
            <label htmlFor="transport-mode-select" className="sr-only">
              HTTP Transport
            </label>
            <select
              id="transport-mode-select"
              value={transportMode}
              disabled={isConnecting || isConnected || isReconnecting}
              onChange={(e) => onTransportModeChange(e.target.value as TransportMode)}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 py-1.5 font-mono text-[11px] text-slate-200 outline-none focus:border-cyan-400/60 disabled:opacity-60"
            >
              <option value="proxy" disabled={proxyAvailable === false}>
                Vite Proxy (/api/esp32)
              </option>
              <option value="direct-cors">Direct HTTP (CORS)</option>
              <option value="direct-no-cors">Direct no-cors (Opaque)</option>
            </select>
          </div>
        </div>

        {/* Configurable Timeouts */}
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
            <span>PROBE TO:</span>
            <select
              aria-label="Connection probe timeout"
              value={connectionTimeoutMs}
              disabled={isConnecting}
              onChange={(e) => onConnectionTimeoutChange(Number(e.target.value))}
              className="bg-transparent text-cyan-200 outline-none"
            >
              <option value={1500} className="bg-slate-900">1500ms</option>
              <option value={3000} className="bg-slate-900">3000ms</option>
              <option value={5000} className="bg-slate-900">5000ms</option>
            </select>
          </label>

          <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
            <span>CMD TO:</span>
            <select
              aria-label="Movement command timeout"
              value={commandTimeoutMs}
              onChange={(e) => onCommandTimeoutChange(Number(e.target.value))}
              className="bg-transparent text-cyan-200 outline-none"
            >
              <option value={1000} className="bg-slate-900">1000ms</option>
              <option value={2000} className="bg-slate-900">2000ms</option>
              <option value={4000} className="bg-slate-900">4000ms</option>
              <option value={8000} className="bg-slate-900">8000ms</option>
            </select>
          </label>
        </div>

        {/* Connect / Disconnect */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="connect-button"
            onClick={onConnect}
            disabled={isConnecting || isConnected}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-gradient-to-r from-cyan-500/25 to-blue-600/30 px-2.5 py-1.5 text-xs font-semibold text-cyan-100 transition hover:from-cyan-500/35 hover:to-blue-600/40 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isConnecting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Probing...
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Connect
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="disconnect-button"
            onClick={onDisconnect}
            disabled={!canDisconnect}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-600/15 px-2.5 py-1.5 text-xs font-semibold text-rose-100 transition hover:border-rose-400 hover:bg-rose-600/30 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-900/70 disabled:text-slate-500"
          >
            <Link2Off className="h-3.5 w-3.5" />
            Disconnect
          </button>
        </div>

        {transportNotice && (
          <div className="flex items-start gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            <span>{transportNotice}</span>
          </div>
        )}

        {/* Required State Badges */}
        <div className="grid grid-cols-2 gap-1 font-mono text-[10px]">
          <button
            type="button"
            onClick={onRefreshWifiDiagnostics}
            title="Click to re-query Windows Wi-Fi adapter state (browser cannot override Windows power-save/auto-switch)"
            className={`flex items-center justify-between gap-1 rounded-md border px-2 py-1 text-left ${
              wifiSsidMatches
                ? 'border-cyan-500/25 bg-cyan-500/10 text-cyan-200'
                : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1">
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span className="truncate">{wifiLabel}</span>
            </span>
            <RefreshCw className="h-2.5 w-2.5 shrink-0 opacity-70" />
          </button>

          <div
            className={`flex items-center gap-1 rounded-md border px-2 py-1 ${
              esp32Online
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : isReconnecting
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-400'
            }`}
          >
            {esp32Online ? (
              <CheckCircle2 className="h-3 w-3 shrink-0" />
            ) : (
              <XCircle className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">
              {esp32Online
                ? 'ESP32 ONLINE'
                : isReconnecting
                  ? 'RECONNECTING'
                  : manuallyDisconnected
                    ? 'MANUALLY DISCONNECTED'
                    : connectionLost
                      ? 'CONNECTION LOST'
                      : 'ESP32 OFFLINE'}
            </span>
          </div>

          <div
            className={`flex items-center gap-1 rounded-md border px-2 py-1 ${
              httpReachable
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-slate-700/80 bg-slate-900/70 text-slate-400'
            }`}
          >
            {httpReachable ? (
              <CheckCircle2 className="h-3 w-3 shrink-0" />
            ) : (
              <XCircle className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">
              {httpReachable ? 'HTTP REACHABLE' : 'HTTP UNREACHABLE'}
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-amber-200">
            <ShieldAlert className="h-3 w-3 shrink-0" />
            <span className="truncate">Motion Unverified</span>
          </div>
        </div>

        {/* Real-Time Diagnostic Grid */}
        <div className="glass-subpanel grid grid-cols-3 gap-x-2 gap-y-1 rounded-xl p-2 font-mono text-[10px]">
          <div>
            <div className="text-[9px] text-slate-500">DURATION</div>
            <div className="text-cyan-200">
              {connectedSince !== null ? formatDuration(connectedDurationSec) : '00:00:00'}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">HEALTH (/status)</div>
            <div className="text-emerald-300">
              {healthCheckCount} OK · 5s
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">LAST COMM</div>
            <div className="truncate text-slate-200">
              {lastCommTime ? new Date(lastCommTime).toLocaleTimeString() : '—'}
            </div>
          </div>

          <div>
            <div className="text-[9px] text-slate-500">GET /</div>
            <div className={verification.root.ok ? 'text-emerald-300' : 'text-slate-300'}>
              {verification.root.ok
                ? `${verification.root.httpStatus ?? 'OPQ'} · ${verification.root.latencyMs ?? '?'}ms`
                : verification.root.errorCode ?? '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">GET /status</div>
            <div className={verification.status.ok ? 'text-emerald-300' : 'text-slate-300'}>
              {verification.status.ok
                ? `${verification.status.httpStatus ?? 'OPQ'} · ${verification.status.latencyMs ?? '?'}ms`
                : verification.status.errorCode ?? '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">RECONNECTS</div>
            <div className={isReconnecting ? 'text-amber-300' : 'text-slate-300'}>
              {isReconnecting
                ? `#${reconnectAttempts}${nextRetryDelayMs ? ` (${Math.round(nextRetryDelayMs / 1000)}s)` : ''}`
                : manuallyDisconnected
                  ? 'DISABLED'
                  : 'AUTO'}
            </div>
          </div>

          <div>
            <div className="text-[9px] text-slate-500">LAST ENDPOINT</div>
            <div className="truncate text-slate-200">{snapshot.lastHttpEndpoint ?? '—'}</div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">RTT / AVG</div>
            <div className="text-cyan-200">
              {snapshot.lastLatencyMs !== null ? `${snapshot.lastLatencyMs}ms` : '—'} /{' '}
              {snapshot.avgLatencyMs !== null ? `${snapshot.avgLatencyMs}ms` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">ACK / FAIL</div>
            <div>
              <span className="text-emerald-300">{snapshot.successfulRequestCount}</span>
              <span className="text-slate-500"> / </span>
              <span className={snapshot.failedRequestCount > 0 ? 'text-rose-300' : 'text-slate-400'}>
                {snapshot.failedRequestCount}
              </span>
            </div>
          </div>
        </div>

        <p
          className={`truncate font-mono text-[10px] ${
            status === 'error'
              ? 'text-rose-300'
              : snapshot.delayedAckWarning || isReconnecting
                ? 'text-amber-200'
                : 'text-slate-400'
          }`}
          title={snapshot.delayedAckWarning ?? statusMessage}
        >
          {snapshot.delayedAckWarning
            ? snapshot.delayedAckWarning
            : !wifiSsidMatches && (isReconnecting || status === 'error')
              ? `Windows Wi-Fi left ${ESP32_DEFAULTS.SSID} — reconnect Wi-Fi`
              : wifiSsidMatches && (isReconnecting || status === 'error')
                ? `Wi-Fi still on ${ESP32_DEFAULTS.SSID} (HTTP/command ACK failed): ${statusMessage}`
                : statusMessage}
        </p>
      </div>
    </section>
  );
}
