import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { JoystickState, MotorDirection } from '../types/controller';

export interface UseJoystickOptions {
  disabled?: boolean;
  deadZone?: number;
  hysteresisDeg?: number;
  onDirectionChange: (direction: MotorDirection) => void;
  onReleaseStop: () => void;
}

const NEUTRAL_JOYSTICK: JoystickState = {
  x: 0,
  y: 0,
  magnitude: 0,
  angleDeg: 0,
  active: false,
  direction: 's',
};

/**
 * Maps normalized joystick coordinates (x: +right, y: +up) into discrete ESP32 commands.
 * Uses angular hysteresis around 45-degree diagonals so boundary noise never causes rapid toggling.
 */
export function mapVectorToDirection(
  x: number,
  y: number,
  previousDirection: MotorDirection,
  deadZone = 0.15,
  hysteresisDeg = 4,
): MotorDirection {
  const magnitude = Math.hypot(x, y);
  if (magnitude < deadZone) {
    return 's';
  }

  const absX = Math.abs(x);
  const absY = Math.abs(y);
  // Small angular hysteresis around 45° diagonals (e.g. ±4° -> tan(49°) ≈ 1.15)
  // prevents diagonal flicker without delaying intentional forward->left/right sweeps.
  const hysteresisRatio = Math.tan(((45 + hysteresisDeg) * Math.PI) / 180);

  if (previousDirection === 'f' && y > 0 && absX <= y * hysteresisRatio) {
    return 'f';
  }
  if (previousDirection === 'b' && y < 0 && absX <= absY * hysteresisRatio) {
    return 'b';
  }
  if (previousDirection === 'r' && x > 0 && absY <= x * hysteresisRatio) {
    return 'r';
  }
  if (previousDirection === 'l' && x < 0 && absY <= absX * hysteresisRatio) {
    return 'l';
  }

  if (absY >= absX) {
    return y >= 0 ? 'f' : 'b';
  }
  return x >= 0 ? 'r' : 'l';
}

export function useJoystick({
  disabled = false,
  deadZone = 0.15,
  hysteresisDeg = 4,
  onDirectionChange,
  onReleaseStop,
}: UseJoystickOptions) {
  const [joystick, setJoystick] = useState<JoystickState>(NEUTRAL_JOYSTICK);
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastDirectionRef = useRef<MotorDirection>('s');

  const resetToCenter = useCallback(
    (emitStop: boolean) => {
      activePointerIdRef.current = null;
      lastDirectionRef.current = 's';
      setJoystick(NEUTRAL_JOYSTICK);
      if (emitStop) {
        onReleaseStop();
      }
    },
    [onReleaseStop],
  );

  // If controls become disabled (disconnect or E-Stop), immediately zero the stick
  useEffect(() => {
    if (disabled && (joystick.active || lastDirectionRef.current !== 's')) {
      resetToCenter(false);
    }
  }, [disabled, joystick.active, resetToCenter]);

  const updateFromClientCoords = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const radius = Math.min(rect.width, rect.height) / 2;
      if (radius <= 0) return;

      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const rawDx = clientX - centerX;
      // Invert screen Y so UP is positive (+1 = FORWARD)
      const rawDy = centerY - clientY;

      const dist = Math.hypot(rawDx, rawDy);
      const clampedDist = Math.min(dist, radius);
      const scale = dist > 0 ? clampedDist / dist : 0;

      const x = Number(((rawDx * scale) / radius).toFixed(3));
      const y = Number(((rawDy * scale) / radius).toFixed(3));
      const magnitude = Number(Math.min(1, clampedDist / radius).toFixed(3));
      const angleDeg = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);

      const nextDir = mapVectorToDirection(x, y, lastDirectionRef.current, deadZone, hysteresisDeg);

      setJoystick({
        x,
        y,
        magnitude,
        angleDeg: magnitude > 0.01 ? angleDeg : 0,
        active: true,
        direction: nextDir,
      });

      if (nextDir !== lastDirectionRef.current) {
        lastDirectionRef.current = nextDir;
        onDirectionChange(nextDir);
      }
    },
    [deadZone, hysteresisDeg, onDirectionChange],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (activePointerIdRef.current !== null) return;

      e.preventDefault();
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic test environments
      }
      updateFromClientCoords(e.clientX, e.clientY);
    },
    [disabled, updateFromClientCoords],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      updateFromClientCoords(e.clientX, e.clientY);
    },
    [disabled, updateFromClientCoords],
  );

  const finishPointer = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors if pointer already ended
      }
      resetToCenter(true);
    },
    [resetToCenter],
  );

  return {
    padRef,
    joystick,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishPointer,
      onPointerCancel: finishPointer,
      onLostPointerCapture: finishPointer,
    },
  };
}
