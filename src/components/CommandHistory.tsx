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
    badge: 'border-blue-400/35 bg-blue-500/15 text-blue-200',
    text: 'QUEUED',
  },
  DISPATCHING: {
    badge: 'border-cyan-400/45 bg-cyan-500/20 text-cyan-200',
    text: 'DISPATCHING',
  },
  'HTTP ACKNOWLEDGED': {
    badge: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
    text: 'ACK',
  },
  FAILED: {
    badge: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
    text: 'FAILED',
  },
  CANCELLED: {
    badge: 'border-slate-600/50 bg-slate-800/70 text-slate-400',
    text: 'CANCELLED',
  },
};

export function CommandHistory({ logs, onClearLogs }: CommandHistoryProps) {
  return (
    <section className="glass-panel flex min-h-0 flex-1 flex-col rounded-2xl p-3">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
            <Terminal className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-bold tracking-wider text-white uppercase">
              Command History
            </h2>
            <p className="text-[10px] text-slate-400">{logs.length}/50 recent HTTP events</p>
          </div>
        </div>

        <button
          type="button"
          data-testid="clear-history-button"
          onClick={onClearLogs}
          disabled={logs.length === 0}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/70 px-2 py-1 text-[10px] text-slate-300 transition hover:text-white disabled:opacity-35"
        >
          <Trash2 className="h-3 w-3" />
          Clear
        </button>
      </div>

      <div
        data-testid="command-history-list"
        className="glass-subpanel min-h-[160px] flex-1 space-y-1 overflow-y-auto rounded-xl p-1.5 font-mono text-[10px] xl:min-h-0"
      >
        {logs.length === 0 ? (
          <div className="flex h-full min-h-[110px] items-center justify-center text-center text-slate-500">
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

            return (
              <div
                key={log.commandId}
                data-testid={`history-entry-${log.commandId}`}
                className={`rounded-lg border px-2 py-1.5 ${
                  log.delayedAck
                    ? 'border-amber-500/35 bg-amber-950/25'
                    : 'border-slate-800/80 bg-slate-900/65'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {log.status === 'HTTP ACKNOWLEDGED' ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                    ) : log.status === 'FAILED' ? (
                      <XCircle className="h-3 w-3 shrink-0 text-rose-400" />
                    ) : log.status === 'DISPATCHING' ? (
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin text-cyan-300" />
                    ) : log.status === 'QUEUED' ? (
                      <Clock className="h-3 w-3 shrink-0 text-blue-300" />
                    ) : (
                      <Ban className="h-3 w-3 shrink-0 text-slate-500" />
                    )}
                    <span className="text-slate-400">{formatTimestamp(log.timestamp)}</span>
                    <span className="font-bold text-white">{log.label}</span>
                  </div>

                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold ${style.badge}`}
                  >
                    {log.status === 'HTTP ACKNOWLEDGED' ? httpText : style.text}
                  </span>
                </div>

                <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span className="truncate text-cyan-300/90">
                    {log.method} {log.endpoint}
                  </span>
                  <span
                    className={`shrink-0 ${
                      log.delayedAck ? 'font-bold text-amber-300' : 'text-slate-300'
                    }`}
                  >
                    {latencyText}
                  </span>
                </div>

                {/* Response, Heartbeat, Scheduler State & Cancellation Reason */}
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[9px] text-slate-400">
                  <span className="truncate">
                    {log.status === 'CANCELLED' && log.cancellationReason
                      ? `Reason: ${log.cancellationReason}`
                      : log.status === 'FAILED' && log.error
                        ? log.error
                        : `Resp: ${log.responseText}`}
                  </span>
                  <span className="shrink-0 text-slate-500">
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
