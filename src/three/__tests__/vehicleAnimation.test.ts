import { describe, expect, it } from 'vitest';
import {
  INITIAL_KINEMATICS_STATE,
  extractTelemetry,
  getCommandedMotionTargets,
  stepVehicleKinematics,
} from '../VehicleAnimation';

describe('VehicleAnimation differential steering & state synchronization', () => {
  it('models differential steering accurately (left stops left wheels, right stops right wheels)', () => {
    const fwd = getCommandedMotionTargets('f', true, false);
    expect(fwd.leftDriveState).toBe('forward');
    expect(fwd.rightDriveState).toBe('forward');

    const rev = getCommandedMotionTargets('b', true, false);
    expect(rev.leftDriveState).toBe('reverse');
    expect(rev.rightDriveState).toBe('reverse');

    // Physical firmware stops left motors and runs right motors forward to turn left
    const left = getCommandedMotionTargets('l', true, false);
    expect(left.leftDriveState).toBe('stop');
    expect(left.targetLeftWheelRate).toBe(0);
    expect(left.rightDriveState).toBe('forward');
    expect(left.targetAngular).toBeGreaterThan(0);

    // Physical firmware stops right motors and runs left motors forward to turn right
    const right = getCommandedMotionTargets('r', true, false);
    expect(right.rightDriveState).toBe('stop');
    expect(right.targetRightWheelRate).toBe(0);
    expect(right.leftDriveState).toBe('forward');
    expect(right.targetAngular).toBeLessThan(0);
  });

  it('synchronizes pose, wheel rotation, and halts cleanly on STOP, disconnect, or E-Stop', () => {
    const state = { ...INITIAL_KINEMATICS_STATE };

    // Forward moves toward -Z and spins both wheel sides equally
    for (let i = 0; i < 20; i += 1) {
      stepVehicleKinematics(state, 'f', true, false, 0.03);
    }
    expect(state.z).toBeLessThan(-0.3);
    expect(state.leftWheelAngle).toBeGreaterThan(1);
    expect(state.rightWheelAngle).toBeGreaterThan(1);

    // Left turn rotates heading positive (+yaw) while right wheels spin faster than left
    const leftAngleBefore = state.leftWheelAngle;
    const rightAngleBefore = state.rightWheelAngle;
    for (let i = 0; i < 20; i += 1) {
      stepVehicleKinematics(state, 'l', true, false, 0.03);
    }
    expect(state.headingRad).toBeGreaterThan(0.2);
    expect(state.rightWheelAngle - rightAngleBefore).toBeGreaterThan(
      state.leftWheelAngle - leftAngleBefore,
    );

    // Emergency Stop / Disconnect brings velocity & chassis tilt back to zero
    for (let i = 0; i < 40; i += 1) {
      stepVehicleKinematics(state, 'f', true, true, 0.04);
    }
    const telemetry = extractTelemetry(state, 'f', true, true);
    expect(telemetry.commandedDirection).toBe('s');
    expect(telemetry.leftWheelState).toBe('stop');
    expect(telemetry.rightWheelState).toBe('stop');
    expect(telemetry.isMoving).toBe(false);
    expect(Math.abs(state.chassisPitch)).toBeLessThan(0.01);
    expect(Math.abs(state.chassisRoll)).toBeLessThan(0.01);
  });
});
