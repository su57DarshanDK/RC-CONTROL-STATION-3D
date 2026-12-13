import { AlertTriangle, Gauge } from 'lucide-react';
import { ESP32_DEFAULTS } from '../types/controller';

interface SpeedControlProps {
  speedPercent: number;
  onSpeedChange: (value: number) => void;
}

export function SpeedControl({ speedPercent, onSpeedChange }: SpeedControlProps) {
  const firmwarePercent = Math.round(
    (ESP32_DEFAULTS.FIRMWARE_PWM_VALUE / ESP32_DEFAULTS.FIRMWARE_PWM_MAX) * 100,
  );

  return (
    <section className="glass-panel rounded-md p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
            <Gauge className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
            Speed Preview
          </h2>
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)]">
            UI {speedPercent}%
          </span>
          <span className="rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] px-1.5 py-0.5 font-semibold text-[var(--status-warning-text)]">
            FW {ESP32_DEFAULTS.FIRMWARE_PWM_VALUE}/255 ({firmwarePercent}%)
          </span>
        </div>
      </div>

      <input
        id="speed-slider"
        aria-label="Speed preview slider"
        type="range"
        min={0}
        max={100}
        step={5}
        value={speedPercent}
        onChange={(e) => onSpeedChange(Number(e.target.value))}
        className="cyber-slider w-full"
      />

      <div className="mt-1.5 flex items-center gap-1.5 rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-tint)] px-2 py-1 text-[10px] text-[var(--status-warning-text)]">
        <AlertTriangle className="h-3 w-3 shrink-0 text-[var(--status-warning)]" />
        <span className="leading-tight">
          Visual preview only — ESP32 firmware runs fixed PWM 150/255.
        </span>
      </div>
    </section>
  );
}
