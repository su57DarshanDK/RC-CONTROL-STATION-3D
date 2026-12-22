import { Ban, CheckCircle2, Clock, Loader2, Terminal, Trash2, XCircle } from 'lucide-react';
import type { CommandLogEntry, CommandPipelineStatus } from '../types/controller';

interface CommandHistoryProps {
  logs: CommandLogEntry[];
  onClearLogs: () => void;
}

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const mmm = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${mmm}`;
}

const STATUS_STYLE: Record<CommandPipelineStatus, { badge: string; text: string }> = {
  QUEUED: {
    badge: 'border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]',
    text: 'QUEUED',
  },
  DISPATCHING: {
    badge: 'border-[var(--accent)]/50 bg-[var(--accent-tint)] text-[var(--accent-text)]',
    text: 'DISPATCHING',
  },
  'HTTP ACKNOWLEDGED': {
    badge: 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--status-success-text)]',
    text: 'ACK',
  },
  FAILED: {
    badge: 'border-[var(--status-error-border)] bg-[var(--status-error-tint)] text-[var(--status-error-text)]',
    text: 'FAILED',
  },
  CANCELLED: {
    badge: 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]',
    text: 'CANCELLED',
  },
};

export function CommandHistory({ logs, onClearLogs }: CommandHistoryProps) {
  return (
    <section className="glass-panel flex min-h-0 flex-1 flex-col rounded-md p-2.5">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
            <Terminal className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
              Command History
            </h2>
            <p className="text-[10px] tabular-nums text-[var(--text-secondary)]">
              {logs.length}/50 recent HTTP events
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="clear-history-button"
          onClick={onClearLogs}
          disabled={logs.length === 0}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-1 text-[10px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-40"
        >
          <Trash2 className="h-3 w-3" />
          Clear
        </button>
      </div>

      <div
        data-testid="command-history-list"
        className="glass-subpanel industrial-scroll min-h-[150px] flex-1 space-y-1 overflow-y-auto rounded p-1.5 font-mono text-[10px] tabular-nums xl:min-h-0"
      >
        {logs.length === 0 ? (
          <div className="flex h-full min-h-[110px] items-center justify-center text-center text-[var(--text-secondary)]">
            No HTTP commands dispatched yet.
          </div>
        ) : (
          logs.map((log) => {
            const style = STATUS_STYLE[log.status];
            const httpText = log.httpStatus
              ? `HTTP ${log.httpStatus}`
              : log.opaque
                ? 'OPAQUE'
                : log.status;
            const latencyText = log.latencyMs !== null ? `${log.latencyMs} ms` : '—';
            const leftStripeClass =
              log.status === 'FAILED'
                ? 'border-l-[var(--status-error)]'
                : log.delayedAck
                  ? 'border-l-[var(--status-warning)]'
                  : log.status === 'HTTP ACKNOWLEDGED'
                    ? 'border-l-[var(--status-success)]'
                    : log.status === 'DISPATCHING'
                      ? 'border-l-[var(--accent)]'
                      : 'border-l-[var(--border-strong)]';

            return (
              <div
                key={log.commandId}
                data-testid={`history-entry-${log.commandId}`}
                className={`rounded border border-l-[3px] px-2 py-1.5 transition-colors ${leftStripeClass} ${
                  log.delayedAck
                    ? 'border-[var(--status-warning-border)] bg-[var(--row-delayed-bg)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-panel)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {log.status === 'HTTP ACKNOWLEDGED' ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--status-success)]" />
                    ) : log.status === 'FAILED' ? (
                      <XCircle className="h-3 w-3 shrink-0 text-[var(--status-error)]" />
                    ) : log.status === 'DISPATCHING' ? (
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--accent)]" />
                    ) : log.status === 'QUEUED' ? (
                      <Clock className="h-3 w-3 shrink-0 text-[var(--text-primary)]" />
                    ) : (
                      <Ban className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
                    )}
                    <span className="text-[var(--text-secondary)]">{formatTimestamp(log.timestamp)}</span>
                    <span className="font-bold text-[var(--text-primary)]">{log.label}</span>
                  </div>

                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${style.badge}`}
                  >
                    {log.status === 'HTTP ACKNOWLEDGED' ? httpText : style.text}
                  </span>
                </div>

                <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px]">
                  <span className="truncate font-medium text-[var(--accent-text)]">
                    {log.method} {log.endpoint}
                  </span>
                  <span
                    className={`shrink-0 font-semibold ${
                      log.delayedAck
                        ? 'text-[var(--status-warning-text)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {latencyText}
                  </span>
                </div>

                {/* Response, Heartbeat, Scheduler State & Cancellation Reason */}
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[9px] text-[var(--text-secondary)]">
                  <span className="truncate">
                    {log.status === 'CANCELLED' && log.cancellationReason
                      ? `Reason: ${log.cancellationReason}`
                      : log.status === 'FAILED' && log.error
                        ? log.error
                        : `Resp: ${log.responseText}`}
                  </span>
                  <span className="shrink-0">
                    {log.schedulerState ?? '—'}
                    {log.heartbeatIntervalMs ? ` · HB ${log.heartbeatIntervalMs}ms` : ''}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
