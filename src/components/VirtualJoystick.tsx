import { Crosshair, SlidersHorizontal } from 'lucide-react';
import { useJoystick } from '../hooks/useJoystick';
import { DIRECTION_LABELS, ESP32_DEFAULTS, type MotorDirection } from '../types/controller';

interface VirtualJoystickProps {
  disabled: boolean;
  emergencyStopped: boolean;
  connected: boolean;
  deadZone: number;
  onDeadZoneChange: (value: number) => void;
  onDirectionChange: (direction: MotorDirection) => void;
  onReleaseStop: () => void;
}

export function VirtualJoystick({
  disabled,
  emergencyStopped,
  connected,
  deadZone,
  onDeadZoneChange,
  onDirectionChange,
  onReleaseStop,
}: VirtualJoystickProps) {
  const { padRef, joystick, handlers } = useJoystick({
    disabled,
    deadZone,
    hysteresisDeg: ESP32_DEFAULTS.DEFAULT_HYSTERESIS_DEG,
    onDirectionChange,
    onReleaseStop,
  });

  const maxTravelPx = 62;
  const puckX = joystick.x * maxTravelPx;
  const puckY = -joystick.y * maxTravelPx;
  const deadZonePercent = Math.round(deadZone * 100);

  return (
    <section className="glass-panel flex flex-col rounded-2xl p-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
            <Crosshair className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-bold tracking-wider text-white uppercase">
            Virtual Joystick
          </h2>
        </div>

        <span
          data-testid="joystick-direction-badge"
          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider ${
            joystick.direction === 's'
              ? 'border-slate-700 bg-slate-900/80 text-slate-300'
              : 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
          }`}
        >
          {DIRECTION_LABELS[joystick.direction]}
        </span>
      </div>

      {/* Circular 3D-Styled Joystick Well */}
      <div className="my-1 flex items-center justify-center">
        <div
          ref={padRef}
          data-testid="virtual-joystick-pad"
          role="application"
          aria-label="Virtual RC Joystick"
          onContextMenu={(e) => e.preventDefault()}
          {...handlers}
          className={`relative flex h-44 w-44 touch-none select-none items-center justify-center rounded-full border-2 transition-all ${
            disabled
              ? 'cursor-not-allowed border-slate-700/60 bg-slate-950/60 opacity-55'
              : joystick.active
                ? 'cursor-grabbing border-cyan-400/70 bg-[radial-gradient(circle_at_center,#0b1d3d_0%,#030816_72%)] shadow-[0_0_32px_rgba(34,211,238,0.28),inset_0_10px_24px_rgba(0,0,0,0.9)]'
                : 'cursor-grab border-cyan-500/35 bg-[radial-gradient(circle_at_center,#091733_0%,#030816_72%)] shadow-[0_12px_24px_rgba(0,0,0,0.65),inset_0_10px_24px_rgba(0,0,0,0.85)] hover:border-cyan-400/55'
          }`}
        >
          <div className="pointer-events-none absolute inset-2 rounded-full border border-cyan-400/20" />
          <div
            className="pointer-events-none absolute h-[86%] w-px rotate-45 bg-gradient-to-b from-transparent via-cyan-400/25 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute h-[86%] w-px -rotate-45 bg-gradient-to-b from-transparent via-cyan-400/25 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute rounded-full border border-dashed border-cyan-300/40 bg-cyan-500/[0.04]"
            style={{ width: `${deadZone * 100}%`, height: `${deadZone * 100}%` }}
            aria-hidden="true"
          />

          <span
            className={`pointer-events-none absolute top-1.5 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'f' ? 'text-cyan-300' : 'text-slate-500'
            }`}
          >
            FWD
          </span>
          <span
            className={`pointer-events-none absolute bottom-1.5 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'b' ? 'text-cyan-300' : 'text-slate-500'
            }`}
          >
            REV
          </span>
          <span
            className={`pointer-events-none absolute left-2 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'l' ? 'text-cyan-300' : 'text-slate-500'
            }`}
          >
            L
          </span>
          <span
            className={`pointer-events-none absolute right-2 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'r' ? 'text-cyan-300' : 'text-slate-500'
            }`}
          >
            R
          </span>

          {joystick.active && (
            <div
              className="pointer-events-none absolute h-1 origin-left rounded-full bg-gradient-to-r from-cyan-500/20 to-cyan-300/75"
              style={{
                width: `${Math.hypot(puckX, puckY)}px`,
                left: '50%',
                top: '50%',
                transform: `translateY(-50%) rotate(${Math.atan2(puckY, puckX)}rad)`,
              }}
              aria-hidden="true"
            />
          )}

          <div className="pointer-events-none flex h-5 w-5 items-center justify-center rounded-full border border-slate-700/80 bg-slate-900/90">
            <div className="h-1.5 w-1.5 rounded-full bg-cyan-400/50" />
          </div>

          <div
            data-testid="virtual-joystick-puck"
            className={`pointer-events-none absolute flex h-11 w-11 items-center justify-center rounded-full border-2 transition-transform ${
              joystick.active ? 'duration-0' : 'duration-150 ease-out'
            } ${
              disabled
                ? 'border-slate-600 bg-slate-800/90'
                : joystick.direction !== 's'
                  ? 'border-cyan-200 bg-[radial-gradient(circle_at_30%_30%,#67e8f9,#0284c7_65%,#0c4a6e)] shadow-[0_8px_18px_rgba(0,0,0,0.75),0_0_22px_rgba(34,211,238,0.7)]'
                  : 'border-cyan-400/70 bg-[radial-gradient(circle_at_30%_30%,#475569,#1e293b_65%,#0f172a)] shadow-[0_8px_18px_rgba(0,0,0,0.8),inset_0_2px_4px_rgba(255,255,255,0.2)]'
            }`}
            style={{ transform: `translate3d(${puckX}px, ${puckY}px, 0)` }}
          >
            <div className="h-4 w-4 rounded-full border border-white/35 bg-white/15" />
          </div>

          {disabled && (
            <div className="pointer-events-none absolute inset-x-4 bottom-5 rounded-md border border-slate-700/70 bg-slate-950/90 px-2 py-0.5 text-center font-mono text-[9px] text-slate-300">
              {emergencyStopped ? 'LOCKED BY E-STOP' : !connected ? 'CONNECT ESP32' : 'DISABLED'}
            </div>
          )}
        </div>
      </div>

      {/* Compact Vector & Dead-Zone Row */}
      <div className="mt-1 flex items-center gap-2 border-t border-slate-800/80 pt-1.5 text-[10px]">
        <span className="shrink-0 font-mono text-slate-400">
          ({joystick.x.toFixed(1)},{joystick.y.toFixed(1)})
        </span>
        <SlidersHorizontal className="h-3 w-3 shrink-0 text-slate-400" />
        <input
          id="deadzone-slider"
          aria-label="Joystick dead zone"
          type="range"
          min={10}
          max={35}
          step={1}
          value={deadZonePercent}
          onChange={(e) => onDeadZoneChange(Number(e.target.value) / 100)}
          className="cyber-slider w-full"
        />
        <span className="shrink-0 font-mono text-cyan-300">DZ {deadZonePercent}%</span>
      </div>
    </section>
  );
}
