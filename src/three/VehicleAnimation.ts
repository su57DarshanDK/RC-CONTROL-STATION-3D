import type { MotorDirection, VehicleAnimationTelemetry, WheelDriveState } from '../types/controller';

export interface VehicleKinematicsState {
  x: number;
  z: number;
  headingRad: number;
  linearSpeed: number;
  angularSpeed: number;
  leftWheelAngle: number;
  rightWheelAngle: number;
  leftWheelRate: number;
  rightWheelRate: number;
  chassisPitch: number;
  chassisRoll: number;
  leftDriveState: WheelDriveState;
  rightDriveState: WheelDriveState;
}

export const INITIAL_KINEMATICS_STATE: VehicleKinematicsState = {
  x: 0,
  z: 0,
  headingRad: 0,
  linearSpeed: 0,
  angularSpeed: 0,
  leftWheelAngle: 0,
  rightWheelAngle: 0,
  leftWheelRate: 0,
  rightWheelRate: 0,
  chassisPitch: 0,
  chassisRoll: 0,
  leftDriveState: 'stop',
  rightDriveState: 'stop',
};

const MAX_LINEAR_SPEED = 1.65; // studio units/sec (visual representation)
const TURN_LINEAR_SPEED = 0.78; // forward arc speed when one side is stopped
const TURN_ANGULAR_SPEED = 1.65; // rad/sec yaw rate during differential steering
const WHEEL_ANGULAR_SPEED = 11.5; // rad/sec wheel spin

interface MotionTargets {
  targetLinear: number;
  targetAngular: number;
  targetLeftWheelRate: number;
  targetRightWheelRate: number;
  targetPitch: number;
  targetRoll: number;
  leftDriveState: WheelDriveState;
  rightDriveState: WheelDriveState;
}

/**
 * Computes commanded motion targets matching the physical ESP32-S3 + L298N behavior:
 * - Forward (f): both sides forward
 * - Backward (b): both sides reverse
 * - Left (l): left motors stopped, right motors forward (left-curving differential turn)
 * - Right (r): right motors stopped, left motors forward (right-curving differential turn)
 * - Stop (s) / disconnected / E-Stop: all motors stopped
 */
export function getCommandedMotionTargets(
  direction: MotorDirection,
  connected: boolean,
  emergencyStopped: boolean,
): MotionTargets {
  if (!connected || emergencyStopped || direction === 's') {
    return {
      targetLinear: 0,
      targetAngular: 0,
      targetLeftWheelRate: 0,
      targetRightWheelRate: 0,
      targetPitch: 0,
      targetRoll: 0,
      leftDriveState: 'stop',
      rightDriveState: 'stop',
    };
  }

  switch (direction) {
    case 'f':
      return {
        targetLinear: MAX_LINEAR_SPEED,
        targetAngular: 0,
        targetLeftWheelRate: WHEEL_ANGULAR_SPEED,
        targetRightWheelRate: WHEEL_ANGULAR_SPEED,
        targetPitch: -0.032, // subtle nose lift on forward torque
        targetRoll: 0,
        leftDriveState: 'forward',
        rightDriveState: 'forward',
      };
    case 'b':
      return {
        targetLinear: -MAX_LINEAR_SPEED * 0.85,
        targetAngular: 0,
        targetLeftWheelRate: -WHEEL_ANGULAR_SPEED * 0.85,
        targetRightWheelRate: -WHEEL_ANGULAR_SPEED * 0.85,
        targetPitch: 0.03,
        targetRoll: 0,
        leftDriveState: 'reverse',
        rightDriveState: 'reverse',
      };
    case 'l':
      return {
        targetLinear: TURN_LINEAR_SPEED,
        targetAngular: TURN_ANGULAR_SPEED, // +yaw curves left in Three.js Y-up
        targetLeftWheelRate: 0, // Differential steering: left side stopped
        targetRightWheelRate: WHEEL_ANGULAR_SPEED,
        targetPitch: -0.014,
        targetRoll: -0.04,
        leftDriveState: 'stop',
        rightDriveState: 'forward',
      };
    case 'r':
      return {
        targetLinear: TURN_LINEAR_SPEED,
        targetAngular: -TURN_ANGULAR_SPEED, // -yaw curves right in Three.js Y-up
        targetLeftWheelRate: WHEEL_ANGULAR_SPEED,
        targetRightWheelRate: 0, // Differential steering: right side stopped
        targetPitch: -0.014,
        targetRoll: 0.04,
        leftDriveState: 'forward',
        rightDriveState: 'stop',
      };
  }
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function stepVehicleKinematics(
  state: VehicleKinematicsState,
  direction: MotorDirection,
  connected: boolean,
  emergencyStopped: boolean,
  dtRaw: number,
): void {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  const targets = getCommandedMotionTargets(direction, connected, emergencyStopped);

  const responseLambda = !connected || emergencyStopped || direction === 's' ? 14 : 10;

  state.linearSpeed = damp(state.linearSpeed, targets.targetLinear, responseLambda, dt);
  state.angularSpeed = damp(state.angularSpeed, targets.targetAngular, responseLambda, dt);
  state.leftWheelRate = damp(state.leftWheelRate, targets.targetLeftWheelRate, 14, dt);
  state.rightWheelRate = damp(state.rightWheelRate, targets.targetRightWheelRate, 14, dt);
  state.chassisPitch = damp(state.chassisPitch, targets.targetPitch, 9, dt);
  state.chassisRoll = damp(state.chassisRoll, targets.targetRoll, 9, dt);

  state.leftDriveState = targets.leftDriveState;
  state.rightDriveState = targets.rightDriveState;

  // Heading = 0 faces -Z in Three.js (forward)
  state.headingRad += state.angularSpeed * dt;
  const forwardX = -Math.sin(state.headingRad);
  const forwardZ = -Math.cos(state.headingRad);

  state.x += forwardX * state.linearSpeed * dt;
  state.z += forwardZ * state.linearSpeed * dt;

  state.leftWheelAngle += state.leftWheelRate * dt;
  state.rightWheelAngle += state.rightWheelRate * dt;
}

export function extractTelemetry(
  state: VehicleKinematicsState,
  direction: MotorDirection,
  connected: boolean,
  emergencyStopped: boolean,
): VehicleAnimationTelemetry {
  const deg = ((-state.headingRad * 180) / Math.PI) % 360;
  const normalizedHeading = Math.round((deg + 360) % 360);
  return {
    commandedDirection: connected && !emergencyStopped ? direction : 's',
    positionX: Number(state.x.toFixed(2)),
    positionZ: Number(state.z.toFixed(2)),
    headingDeg: normalizedHeading,
    leftWheelState: state.leftDriveState,
    rightWheelState: state.rightDriveState,
    isMoving:
      connected &&
      !emergencyStopped &&
      (Math.abs(state.linearSpeed) > 0.03 || Math.abs(state.angularSpeed) > 0.03),
  };
}
