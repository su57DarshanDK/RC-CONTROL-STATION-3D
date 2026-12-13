import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gamepad2,
  Keyboard,
  Octagon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  ESP32_DEFAULTS,
  resolveKeyboardAction,
  type CommandSource,
  type MotorDirection,
} from '../types/controller';

interface DirectionControlsProps {
  disabled: boolean;
  currentCommand: MotorDirection;
  isKeepAliveActive: boolean;
  onDirectionPress: (direction: MotorDirection, source: CommandSource) => void;
  onReleaseStop: (source: CommandSource) => void;
  onManualStop: () => void;
  onTriggerEmergencyStop: () => void;
}

export function DirectionControls({
  disabled,
  currentCommand,
  isKeepAliveActive,
  onDirectionPress,
  onReleaseStop,
  onManualStop,
  onTriggerEmergencyStop,
}: DirectionControlsProps) {
  const [keyboardEnabled, setKeyboardEnabled] = useState(true);
  const [activeKeyLabel, setActiveKeyLabel] = useState<string | null>(null);
  const activePointerDirRef = useRef<{ pointerId: number; dir: MotorDirection } | null>(null);
  const activeKeyCodeRef = useRef<string | null>(null);

  const displayedKeyLabel = disabled ? null : activeKeyLabel;

  // Clear held key/pointer refs immediately if controls lock (disconnect or E-Stop)
  useEffect(() => {
    if (disabled) {
      activePointerDirRef.current = null;
      activeKeyCodeRef.current = null;
    }
  }, [disabled]);

  const handlePadDown = useCallback(
    (dir: MotorDirection) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();

      activePointerDirRef.current = { pointerId: e.pointerId, dir };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in synthetic environments
      }
      onDirectionPress(dir, 'dpad');
    },
    [disabled, onDirectionPress],
  );

  const handlePadRelease = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const current = activePointerDirRef.current;
      if (!current || current.pointerId !== e.pointerId) return;
      activePointerDirRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if already released
      }
      // If controls already became disabled (e.g. E-Stop / connection loss), stop is already handled
      if (!disabled) {
        onReleaseStop('dpad');
      }
    },
    [disabled, onReleaseStop],
  );

  // Keyboard drive: WASD / Arrows for direction, Spacebar (and Escape) for Emergency Stop
  useEffect(() => {
    if (!keyboardEnabled) return;

    const isEditableElement = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      if (e.repeat) return;

      const action = resolveKeyboardAction(e.code, disabled);
      if (!action) return;

      if (action.type === 'estop') {
        e.preventDefault();
        activeKeyCodeRef.current = null;
        setActiveKeyLabel(null);
        onTriggerEmergencyStop();
        return;
      }

      e.preventDefault();
      // Latest-key-wins without conflicting simultaneous commands
      activeKeyCodeRef.current = e.code;
      setActiveKeyLabel(e.key.toUpperCase());
      onDirectionPress(action.direction, 'keyboard');
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (activeKeyCodeRef.current === e.code) {
        activeKeyCodeRef.current = null;
        setActiveKeyLabel(null);
        onReleaseStop('keyboard');
      }
    };

    const handleBlur = () => {
      if (activeKeyCodeRef.current !== null) {
        activeKeyCodeRef.current = null;
        setActiveKeyLabel(null);
        onReleaseStop('safety');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [keyboardEnabled, disabled, onDirectionPress, onReleaseStop, onTriggerEmergencyStop]);

  const dpadBtnClass = (dir: MotorDirection) => {
    const isActive = currentCommand === dir;
    return `flex h-11 w-full touch-none select-none items-center justify-center gap-1 rounded-xl border text-xs font-semibold transition-all ${
      disabled
        ? 'cursor-not-allowed border-slate-800 bg-slate-900/40 text-slate-600'
        : isActive
          ? 'border-cyan-300 bg-gradient-to-b from-cyan-500/35 to-blue-600/35 text-white shadow-[0_0_18px_rgba(34,211,238,0.4)] scale-[0.98]'
          : 'border-cyan-500/25 bg-slate-900/80 text-slate-200 hover:border-cyan-400/50 hover:bg-slate-800/90 active:scale-[0.97]'
    }`;
  };

  return (
    <section className="glass-panel rounded-2xl p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-blue-400/25 bg-blue-500/10 text-blue-300">
            <Gamepad2 className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-bold tracking-wider text-white uppercase">
              Directional Pad
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setKeyboardEnabled((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium transition ${
            keyboardEnabled
              ? 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200'
              : 'border-slate-700 bg-slate-900/60 text-slate-400'
          }`}
          title="Toggle WASD / Arrow keyboard drive"
        >
          <Keyboard className="h-3 w-3" />
          {keyboardEnabled ? (displayedKeyLabel ? `KEY: ${displayedKeyLabel}` : 'Keys ON') : 'Keys OFF'}
        </button>
      </div>

      {/* Compact 3x3 D-Pad */}
      <div className="mx-auto grid max-w-[240px] grid-cols-3 gap-1.5">
        <div />
        <button
          type="button"
          data-testid="dpad-forward"
          disabled={disabled}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePadDown('f')}
          onPointerUp={handlePadRelease}
          onPointerCancel={handlePadRelease}
          onLostPointerCapture={handlePadRelease}
          className={dpadBtnClass('f')}
        >
          <ArrowUp className="h-4 w-4" />
          <span className="font-mono text-[10px]">FWD</span>
        </button>
        <div />

        <button
          type="button"
          data-testid="dpad-left"
          disabled={disabled}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePadDown('l')}
          onPointerUp={handlePadRelease}
          onPointerCancel={handlePadRelease}
          onLostPointerCapture={handlePadRelease}
          className={dpadBtnClass('l')}
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="font-mono text-[10px]">LEFT</span>
        </button>

        <button
          type="button"
          data-testid="dpad-stop"
          onContextMenu={(e) => e.preventDefault()}
          onClick={onManualStop}
          className={`flex h-11 w-full touch-none select-none items-center justify-center gap-1 rounded-xl border text-xs font-bold transition-all active:scale-95 ${
            currentCommand === 's'
              ? 'border-rose-400/50 bg-rose-500/20 text-rose-100'
              : 'border-rose-500/45 bg-rose-600/25 text-white hover:bg-rose-600/40'
          }`}
        >
          <Octagon className="h-4 w-4" />
          <span className="font-mono text-[10px]">STOP</span>
        </button>

        <button
          type="button"
          data-testid="dpad-right"
          disabled={disabled}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePadDown('r')}
          onPointerUp={handlePadRelease}
          onPointerCancel={handlePadRelease}
          onLostPointerCapture={handlePadRelease}
          className={dpadBtnClass('r')}
        >
          <ArrowRight className="h-4 w-4" />
          <span className="font-mono text-[10px]">RIGHT</span>
        </button>

        <div />
        <button
          type="button"
          data-testid="dpad-backward"
          disabled={disabled}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePadDown('b')}
          onPointerUp={handlePadRelease}
          onPointerCancel={handlePadRelease}
          onLostPointerCapture={handlePadRelease}
          className={dpadBtnClass('b')}
        >
          <ArrowDown className="h-4 w-4" />
          <span className="font-mono text-[10px]">REV</span>
        </button>
        <div />
      </div>

      {/* Keyboard & Keepalive Footer */}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5 font-mono text-[10px] text-slate-400">
        <span>
          <span className="text-slate-200">WASD/Arrows</span> ·{' '}
          <span className="text-rose-300">Space=E-STOP</span>
        </span>
        <span className="flex items-center gap-1">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isKeepAliveActive ? 'animate-ping bg-cyan-400' : 'bg-slate-600'
            }`}
          />
          {isKeepAliveActive ? `${ESP32_DEFAULTS.KEEPALIVE_INTERVAL_MS}ms` : 'IDLE'}
        </span>
      </div>
    </section>
  );
}
