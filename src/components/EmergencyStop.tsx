import { AlertOctagon, Lock, OctagonX, ShieldCheck, Unlock } from 'lucide-react';

interface EmergencyStopProps {
  emergencyStopped: boolean;
  connected: boolean;
  onTriggerEmergencyStop: () => void;
  onReleaseEmergencyStop: () => void;
  onManualStop: () => void;
}

export function EmergencyStop({
  emergencyStopped,
  connected,
  onTriggerEmergencyStop,
  onReleaseEmergencyStop,
  onManualStop,
}: EmergencyStopProps) {
  return (
    <section
      className={`glass-panel rounded-md p-2.5 transition-colors ${
        emergencyStopped ? 'border-[var(--status-error)] ring-1 ring-[var(--status-error)]/35' : ''
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 text-[var(--status-error-text)]" />
          <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
            Safety Interlock
          </h2>
        </div>

        <span
          data-testid="estop-state-badge"
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[9px] font-semibold tracking-wider uppercase ${
            emergencyStopped
              ? 'border-[var(--status-error-border)] bg-[var(--status-error-tint)] text-[var(--status-error-text)]'
              : 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--status-success-text)]'
          }`}
        >
          {emergencyStopped ? (
            <>
              <Lock className="h-2.5 w-2.5" /> LATCHED
            </>
          ) : (
            <>
              <ShieldCheck className="h-2.5 w-2.5" /> ARMED
            </>
          )}
        </span>
      </div>

      <button
        type="button"
        data-testid="emergency-stop-button"
        onClick={onTriggerEmergencyStop}
        className={`flex w-full items-center justify-center gap-2 rounded border-2 px-3 py-2 text-xs font-bold tracking-[0.12em] text-[#FFFFFF] uppercase transition-colors active:translate-y-px sm:text-sm ${
          emergencyStopped
            ? 'border-[#8D2C25] bg-[#9E322A] ring-2 ring-[#C7463D]/35'
            : 'border-[#A83830] bg-[#C7463D] hover:bg-[#B23B33]'
        }`}
      >
        <OctagonX className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
        <span>{emergencyStopped ? 'E-STOP ENGAGED' : 'EMERGENCY STOP'}</span>
      </button>

      <div className="mt-2">
        {emergencyStopped ? (
          <button
            type="button"
            data-testid="release-estop-button"
            onClick={onReleaseEmergencyStop}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--status-warning-text)] uppercase transition-colors hover:opacity-90"
          >
            <Unlock className="h-3.5 w-3.5" />
            Release Latch (Stays Stopped)
          </button>
        ) : (
          <button
            type="button"
            data-testid="manual-stop-button"
            onClick={onManualStop}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase transition-colors hover:border-[var(--status-error-border)] hover:bg-[var(--surface-hover)]"
          >
            <OctagonX className="h-3.5 w-3.5 text-[var(--status-error-text)]" />
            Manual STOP (/cmd?m=s) {!connected ? '(Offline)' : ''}
          </button>
        )}
      </div>
    </section>
  );
}
