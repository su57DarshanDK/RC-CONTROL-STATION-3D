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
    <section className="glass-panel shrink-0 rounded-md p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
            <Wifi className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
            Connection &amp; Diagnostics
          </h2>
        </div>

        <span
          data-testid="connection-status-badge"
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${
            isConnected
              ? 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--status-success-text)]'
              : isReconnecting
                ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] text-[var(--status-warning-text)]'
                : isConnecting
                  ? 'border-[var(--accent)]/45 bg-[var(--accent-tint)] text-[var(--accent-text)]'
                  : status === 'error'
                    ? 'border-[var(--status-error-border)] bg-[var(--status-error-tint)] text-[var(--status-error-text)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isConnected
                ? 'bg-[var(--status-success)]'
                : isReconnecting
                  ? 'bg-[var(--status-warning)]'
                  : isConnecting
                    ? 'bg-[var(--accent)]'
                    : status === 'error'
                      ? 'bg-[var(--status-error)]'
                      : 'bg-[var(--text-secondary)]'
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
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-1 pr-6 font-mono text-[11px] tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:bg-[var(--surface-disabled)] disabled:text-[var(--text-secondary)]"
              />
              <button
                type="button"
                onClick={() => onIpAddressChange(ESP32_DEFAULTS.IP)}
                disabled={
                  isConnecting || isConnected || isReconnecting || ipAddress === ESP32_DEFAULTS.IP
                }
                title="Reset to 192.168.4.1"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--accent)] disabled:opacity-35"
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
              className="w-full rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:bg-[var(--surface-disabled)] disabled:text-[var(--text-secondary)]"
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
          <label className="flex items-center justify-between gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] px-2 py-1 text-[var(--text-secondary)]">
            <span>PROBE TO:</span>
            <select
              aria-label="Connection probe timeout"
              value={connectionTimeoutMs}
              disabled={isConnecting}
              onChange={(e) => onConnectionTimeoutChange(Number(e.target.value))}
              className="bg-transparent font-semibold tabular-nums text-[var(--text-primary)] outline-none"
            >
              <option value={1500} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                1500ms
              </option>
              <option value={3000} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                3000ms
              </option>
              <option value={5000} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                5000ms
              </option>
            </select>
          </label>

          <label className="flex items-center justify-between gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] px-2 py-1 text-[var(--text-secondary)]">
            <span>CMD TO:</span>
            <select
              aria-label="Movement command timeout"
              value={commandTimeoutMs}
              onChange={(e) => onCommandTimeoutChange(Number(e.target.value))}
              className="bg-transparent font-semibold tabular-nums text-[var(--text-primary)] outline-none"
            >
              <option value={1000} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                1000ms
              </option>
              <option value={2000} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                2000ms
              </option>
              <option value={4000} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                4000ms
              </option>
              <option value={8000} className="bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                8000ms
              </option>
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
            className="flex items-center justify-center gap-1.5 rounded border border-[var(--accent-border)] bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[var(--accent-hover)] active:translate-y-px disabled:cursor-not-allowed disabled:border-[var(--border-hairline)] disabled:bg-[var(--bg-secondary)] disabled:text-[var(--text-secondary)]"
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
            className="flex items-center justify-center gap-1.5 rounded border border-[var(--status-error-border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--status-error-text)] transition-colors hover:bg-[var(--status-error-tint)] active:translate-y-px disabled:cursor-not-allowed disabled:border-[var(--border-hairline)] disabled:bg-[var(--surface-disabled)] disabled:text-[var(--text-secondary)]/65"
          >
            <Link2Off className="h-3.5 w-3.5" />
            Disconnect
          </button>
        </div>

        {transportNotice && (
          <div className="flex items-start gap-1.5 rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] px-2 py-1 text-[10px] text-[var(--status-warning-text)]">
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
            className={`flex items-center justify-between gap-1 rounded border px-2 py-1 text-left transition-colors ${
              wifiSsidMatches
                ? 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--text-primary)] hover:opacity-90'
                : 'border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] text-[var(--status-warning-text)] hover:opacity-90'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1">
              <CheckCircle2
                className={`h-3 w-3 shrink-0 ${
                  wifiSsidMatches ? 'text-[var(--status-success)]' : 'text-[var(--status-warning)]'
                }`}
              />
              <span className="truncate font-medium">{wifiLabel}</span>
            </span>
            <RefreshCw className="h-2.5 w-2.5 shrink-0 text-[var(--text-secondary)]" />
          </button>

          <div
            className={`flex items-center gap-1 rounded border px-2 py-1 font-medium ${
              esp32Online
                ? 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--status-success-text)]'
                : isReconnecting
                  ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] text-[var(--status-warning-text)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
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
            className={`flex items-center gap-1 rounded border px-2 py-1 font-medium ${
              httpReachable
                ? 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--status-success-text)]'
                : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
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

          <div className="flex items-center gap-1 rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] px-2 py-1 font-medium text-[var(--status-warning-text)]">
            <ShieldAlert className="h-3 w-3 shrink-0 text-[var(--status-warning)]" />
            <span className="truncate">Motion Unverified</span>
          </div>
        </div>

        {/* Real-Time Diagnostic Grid */}
        <div className="glass-subpanel grid grid-cols-3 gap-x-2 gap-y-1.5 rounded p-2 font-mono text-[10px] tabular-nums">
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">DURATION</div>
            <div className="font-semibold text-[var(--text-primary)]">
              {connectedSince !== null ? formatDuration(connectedDurationSec) : '00:00:00'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">HEALTH (/status)</div>
            <div className="font-semibold text-[var(--status-success-text)]">
              {healthCheckCount} OK · 5s
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">LAST COMM</div>
            <div className="truncate font-semibold text-[var(--text-primary)]">
              {lastCommTime ? new Date(lastCommTime).toLocaleTimeString() : '—'}
            </div>
          </div>

          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">GET /</div>
            <div
              className={
                verification.root.ok
                  ? 'font-semibold text-[var(--status-success-text)]'
                  : 'text-[var(--text-secondary)]'
              }
            >
              {verification.root.ok
                ? `${verification.root.httpStatus ?? 'OPQ'} · ${verification.root.latencyMs ?? '?'}ms`
                : verification.root.errorCode ?? '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">GET /status</div>
            <div
              className={
                verification.status.ok
                  ? 'font-semibold text-[var(--status-success-text)]'
                  : 'text-[var(--text-secondary)]'
              }
            >
              {verification.status.ok
                ? `${verification.status.httpStatus ?? 'OPQ'} · ${verification.status.latencyMs ?? '?'}ms`
                : verification.status.errorCode ?? '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">RECONNECTS</div>
            <div
              className={
                isReconnecting
                  ? 'font-semibold text-[var(--status-warning-text)]'
                  : 'text-[var(--text-primary)]'
              }
            >
              {isReconnecting
                ? `#${reconnectAttempts}${nextRetryDelayMs ? ` (${Math.round(nextRetryDelayMs / 1000)}s)` : ''}`
                : manuallyDisconnected
                  ? 'DISABLED'
                  : 'AUTO'}
            </div>
          </div>

          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">LAST ENDPOINT</div>
            <div className="truncate font-semibold text-[var(--text-primary)]">
              {snapshot.lastHttpEndpoint ?? '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">RTT / AVG</div>
            <div className="font-semibold text-[var(--text-primary)]">
              {snapshot.lastLatencyMs !== null ? `${snapshot.lastLatencyMs}ms` : '—'} /{' '}
              {snapshot.avgLatencyMs !== null ? `${snapshot.avgLatencyMs}ms` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">ACK / FAIL</div>
            <div className="font-semibold">
              <span className="text-[var(--status-success-text)]">
                {snapshot.successfulRequestCount}
              </span>
              <span className="text-[var(--text-secondary)]"> / </span>
              <span
                className={
                  snapshot.failedRequestCount > 0
                    ? 'text-[var(--status-error-text)]'
                    : 'text-[var(--text-secondary)]'
                }
              >
                {snapshot.failedRequestCount}
              </span>
            </div>
          </div>
        </div>

        <p
          className={`truncate font-mono text-[10px] ${
            status === 'error'
              ? 'font-medium text-[var(--status-error-text)]'
              : snapshot.delayedAckWarning || isReconnecting
                ? 'font-medium text-[var(--status-warning-text)]'
                : 'text-[var(--text-secondary)]'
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
