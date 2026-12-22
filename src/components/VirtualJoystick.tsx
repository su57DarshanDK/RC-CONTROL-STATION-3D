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
    <section className="glass-panel flex flex-col rounded-md p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
            <Crosshair className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
            Virtual Joystick
          </h2>
        </div>

        <span
          data-testid="joystick-direction-badge"
          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${
            joystick.direction === 's'
              ? 'border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]'
              : 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--accent-text)]'
          }`}
        >
          {DIRECTION_LABELS[joystick.direction]}
        </span>
      </div>

      {/* Circular Industrial Machined Joystick Well */}
      <div className="my-1 flex items-center justify-center">
        <div
          ref={padRef}
          data-testid="virtual-joystick-pad"
          role="application"
          aria-label="Virtual RC Joystick"
          onContextMenu={(e) => e.preventDefault()}
          {...handlers}
          style={{
            boxShadow: disabled ? undefined : 'var(--joy-well-shadow)',
          }}
          className={`relative flex h-44 w-44 touch-none select-none items-center justify-center rounded-full border-2 transition-colors ${
            disabled
              ? 'cursor-not-allowed border-[var(--border-hairline)] bg-[var(--surface-disabled)] opacity-60'
              : joystick.active
                ? 'cursor-grabbing border-[var(--accent)] bg-[var(--joy-well-active-bg)]'
                : 'cursor-grab border-[var(--joy-well-border)] bg-[var(--joy-well-bg)] hover:border-[var(--border-strong)]'
          }`}
        >
          <div className="pointer-events-none absolute inset-2.5 rounded-full border border-[var(--border-hairline)]" />
          <div className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-[var(--border-strong)]/25" />
          <div
            className="pointer-events-none absolute h-[86%] w-px rotate-45 bg-[var(--joy-crosshair)]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute h-[86%] w-px -rotate-45 bg-[var(--joy-crosshair)]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute rounded-full border border-dashed border-[var(--text-secondary)]/60 bg-[var(--text-primary)]/[0.04]"
            style={{ width: `${deadZone * 100}%`, height: `${deadZone * 100}%` }}
            aria-hidden="true"
          />

          <span
            className={`pointer-events-none absolute top-1.5 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'f' ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            FWD
          </span>
          <span
            className={`pointer-events-none absolute bottom-1.5 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'b' ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            REV
          </span>
          <span
            className={`pointer-events-none absolute left-2 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'l' ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            L
          </span>
          <span
            className={`pointer-events-none absolute right-2 font-mono text-[9px] font-bold tracking-widest ${
              joystick.direction === 'r' ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            R
          </span>

          {joystick.active && (
            <div
              className="pointer-events-none absolute h-1 origin-left rounded-full bg-[var(--accent)]"
              style={{
                width: `${Math.hypot(puckX, puckY)}px`,
                left: '50%',
                top: '50%',
                transform: `translateY(-50%) rotate(${Math.atan2(puckY, puckX)}rad)`,
              }}
              aria-hidden="true"
            />
          )}

          <div className="pointer-events-none flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-panel)]">
            <div className="h-1.5 w-1.5 rounded-full bg-[var(--text-primary)]" />
          </div>

          <div
            data-testid="virtual-joystick-puck"
            className={`pointer-events-none absolute flex h-11 w-11 items-center justify-center rounded-full border-2 transition-transform ${
              joystick.active ? 'duration-0' : 'duration-150 ease-out'
            } ${
              disabled
                ? 'border-[var(--border-strong)] bg-[var(--border-hairline)]'
                : joystick.direction !== 's'
                  ? 'border-[var(--accent-border)] bg-[var(--accent)] shadow-[0_4px_10px_rgba(0,0,0,0.3)]'
                  : 'border-[var(--joy-puck-idle-border)] bg-[var(--joy-puck-idle)] shadow-[0_4px_10px_rgba(0,0,0,0.28)]'
            }`}
            style={{ transform: `translate3d(${puckX}px, ${puckY}px, 0)` }}
          >
            <div className="h-3.5 w-3.5 rounded-full border border-[#FFFFFF]/35 bg-[#FFFFFF]/15" />
          </div>

          {disabled && (
            <div className="pointer-events-none absolute inset-x-4 bottom-5 rounded border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2 py-0.5 text-center font-mono text-[9px] font-semibold text-[var(--text-primary)]">
              {emergencyStopped ? 'LOCKED BY E-STOP' : !connected ? 'CONNECT ESP32' : 'DISABLED'}
            </div>
          )}
        </div>
      </div>

      {/* Compact Vector & Dead-Zone Row */}
      <div className="mt-1 flex items-center gap-2 border-t border-[var(--border-hairline)] pt-1.5 text-[10px]">
        <span className="shrink-0 font-mono tabular-nums text-[var(--text-secondary)]">
          ({joystick.x.toFixed(1)},{joystick.y.toFixed(1)})
        </span>
        <SlidersHorizontal className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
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
        <span className="shrink-0 font-mono font-semibold tabular-nums text-[var(--text-primary)]">
          DZ {deadZonePercent}%
        </span>
      </div>
    </section>
  );
}
