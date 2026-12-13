import { describe, expect, it } from 'vitest';
import { resolveKeyboardAction } from '../../types/controller';
import { mapVectorToDirection } from '../useJoystick';

describe('Joystick & Keyboard directional mapping', () => {
  it('returns STOP inside the configured dead zone', () => {
    expect(mapVectorToDirection(0, 0, 's', 0.15, 4)).toBe('s');
    expect(mapVectorToDirection(0.08, 0.1, 'f', 0.15, 4)).toBe('s');
  });

  it('maps immediate left, right, forward, and backward joystick positions', () => {
    expect(mapVectorToDirection(0, 0.8, 's', 0.15, 4)).toBe('f');
    expect(mapVectorToDirection(0, -0.8, 's', 0.15, 4)).toBe('b');
    expect(mapVectorToDirection(-0.8, 0, 's', 0.15, 4)).toBe('l');
    expect(mapVectorToDirection(0.8, 0, 's', 0.15, 4)).toBe('r');
  });

  it('transitions rapidly from forward to left/right while preventing 45-degree boundary flicker', () => {
    expect(mapVectorToDirection(0.62, 0.6, 'f', 0.15, 4)).toBe('f');
    expect(mapVectorToDirection(-0.75, 0.55, 'f', 0.15, 4)).toBe('l');
    expect(mapVectorToDirection(0.75, 0.55, 'f', 0.15, 4)).toBe('r');
    expect(mapVectorToDirection(0.7, 0.1, 'l', 0.15, 4)).toBe('r');
  });

  it('maps WASD and Arrow keys to movements and Spacebar to Emergency Stop even when drive is locked', () => {
    expect(resolveKeyboardAction('KeyW', false)).toEqual({ type: 'move', direction: 'f' });
    expect(resolveKeyboardAction('ArrowUp', false)).toEqual({ type: 'move', direction: 'f' });
    expect(resolveKeyboardAction('KeyS', false)).toEqual({ type: 'move', direction: 'b' });
    expect(resolveKeyboardAction('ArrowDown', false)).toEqual({ type: 'move', direction: 'b' });
    expect(resolveKeyboardAction('KeyA', false)).toEqual({ type: 'move', direction: 'l' });
    expect(resolveKeyboardAction('ArrowLeft', false)).toEqual({ type: 'move', direction: 'l' });
    expect(resolveKeyboardAction('KeyD', false)).toEqual({ type: 'move', direction: 'r' });
    expect(resolveKeyboardAction('ArrowRight', false)).toEqual({ type: 'move', direction: 'r' });

    // Spacebar always triggers Emergency Stop
    expect(resolveKeyboardAction('Space', false)).toEqual({ type: 'estop' });
    expect(resolveKeyboardAction('Space', true)).toEqual({ type: 'estop' });
    expect(resolveKeyboardAction('KeyW', true)).toBeNull();
  });
});
