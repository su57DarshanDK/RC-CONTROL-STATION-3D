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
      className={`glass-panel rounded-2xl p-3 transition-all ${
        emergencyStopped
          ? 'border-red-500/60 shadow-[0_0_28px_rgba(239,68,68,0.22)]'
          : ''
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 text-rose-400" />
          <h2 className="text-xs font-bold tracking-wider text-white uppercase">
            Safety Interlock
          </h2>
        </div>

        <span
          data-testid="estop-state-badge"
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
            emergencyStopped
              ? 'border-red-400/60 bg-red-500/20 text-red-200'
              : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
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
        className={`flex w-full items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-extrabold tracking-[0.14em] text-white uppercase transition-all active:scale-[0.98] ${
          emergencyStopped
            ? 'border-red-300 bg-gradient-to-b from-red-600 to-red-700 shadow-[0_0_26px_rgba(239,68,68,0.55)]'
            : 'border-red-500/75 bg-gradient-to-b from-red-600/90 to-red-700/90 shadow-[0_10px_24px_-10px_rgba(239,68,68,0.65)] hover:border-red-400 hover:from-red-500 hover:to-red-600'
        }`}
      >
        <OctagonX className="h-5 w-5 shrink-0" />
        <span>{emergencyStopped ? 'E-STOP ENGAGED' : 'EMERGENCY STOP'}</span>
      </button>

      <div className="mt-2">
        {emergencyStopped ? (
          <button
            type="button"
            data-testid="release-estop-button"
            onClick={onReleaseEmergencyStop}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/20 px-3 py-1.5 text-[11px] font-bold tracking-wider text-amber-100 uppercase transition hover:bg-amber-500/30"
          >
            <Unlock className="h-3.5 w-3.5" />
            Release Latch (Stays Stopped)
          </button>
        ) : (
          <button
            type="button"
            data-testid="manual-stop-button"
            onClick={onManualStop}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-600/70 bg-slate-900/80 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-slate-200 uppercase transition hover:border-cyan-400/45 hover:bg-slate-800 hover:text-white"
          >
            <OctagonX className="h-3.5 w-3.5 text-rose-400" />
            Manual STOP (/cmd?m=s) {!connected ? '(Offline)' : ''}
          </button>
        )}
      </div>
    </section>
  );
}
