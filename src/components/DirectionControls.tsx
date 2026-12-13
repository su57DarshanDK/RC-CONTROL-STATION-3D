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
    return `flex h-10 w-full touch-none select-none items-center justify-center gap-1 rounded border text-xs font-semibold transition-colors ${
      disabled
        ? 'cursor-not-allowed border-[var(--border-hairline)] bg-[var(--surface-disabled)] text-[var(--text-secondary)]/55'
        : isActive
          ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[#FFFFFF] translate-y-px'
          : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] active:translate-y-px'
    }`;
  };

  return (
    <section className="glass-panel rounded-md p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
            <Gamepad2 className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
              Directional Pad
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setKeyboardEnabled((v) => !v)}
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
            keyboardEnabled
              ? 'border-[var(--status-success-border)] bg-[var(--status-success-tint)] text-[var(--status-success-text)]'
              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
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
          className={`flex h-10 w-full touch-none select-none items-center justify-center gap-1 rounded border text-xs font-bold transition-colors active:translate-y-px ${
            currentCommand === 's'
              ? 'border-[var(--status-error-border)] bg-[var(--status-error-tint)] text-[var(--status-error-text)]'
              : 'border-[#A83830] bg-[#C7463D] text-[#FFFFFF] hover:bg-[#B23B33]'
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
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
        <span>
          <span className="font-semibold text-[var(--text-primary)]">WASD/Arrows</span> ·{' '}
          <span className="font-semibold text-[var(--status-error-text)]">Space=E-STOP</span>
        </span>
        <span className="flex items-center gap-1 tabular-nums">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isKeepAliveActive ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
            }`}
          />
          {isKeepAliveActive ? `${ESP32_DEFAULTS.KEEPALIVE_INTERVAL_MS}ms` : 'IDLE'}
        </span>
      </div>
    </section>
  );
}
