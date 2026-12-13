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
    <section className="glass-panel rounded-2xl p-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-500/10 text-amber-300">
            <Gauge className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-bold tracking-wider text-white uppercase">
            Speed Preview
          </h2>
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[10px]">
          <span className="rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 font-bold text-cyan-200">
            UI {speedPercent}%
          </span>
          <span className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 font-bold text-amber-200">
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

      <div className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-100/90">
        <AlertTriangle className="h-3 w-3 shrink-0 text-amber-300" />
        <span className="leading-tight">
          Visual preview only — ESP32 firmware runs fixed PWM 150/255.
        </span>
      </div>
    </section>
  );
}
