import { ContactShadows, Grid, OrbitControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Group, Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraPreset, MotorDirection, VehicleAnimationTelemetry } from '../types/controller';
import { RobotCarModel } from './RobotCarModel';
import {
  INITIAL_KINEMATICS_STATE,
  extractTelemetry,
  stepVehicleKinematics,
  type VehicleKinematicsState,
} from './VehicleAnimation';

interface VehicleSceneProps {
  commandedDirection: MotorDirection;
  connected: boolean;
  emergencyStopped: boolean;
  cameraPreset: CameraPreset;
  cameraResetNonce: number;
  poseResetNonce: number;
  onTelemetryUpdate: (telemetry: VehicleAnimationTelemetry) => void;
}

const PRESET_OFFSETS: Record<CameraPreset, [number, number, number]> = {
  threeQuarter: [2.45, 1.8, 2.7],
  front: [0, 1.15, -3.1],
  rear: [0, 1.25, 3.1],
  left: [-3.15, 1.18, 0],
  right: [3.15, 1.18, 0],
  top: [0, 4.0, 0.35],
};

export function VehicleScene({
  commandedDirection,
  connected,
  emergencyStopped,
  cameraPreset,
  cameraResetNonce,
  poseResetNonce,
  onTelemetryUpdate,
}: VehicleSceneProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const vehicleRootRef = useRef<Group | null>(null);
  const chassisBodyRef = useRef<Group | null>(null);
  const flWheelRef = useRef<Group | null>(null);
  const frWheelRef = useRef<Group | null>(null);
  const rlWheelRef = useRef<Group | null>(null);
  const rrWheelRef = useRef<Group | null>(null);
  const gridWrapperRef = useRef<Group | null>(null);

  const kinematicsRef = useRef<VehicleKinematicsState>({ ...INITIAL_KINEMATICS_STATE });
  const prevCarPosRef = useRef(new Vector3(0, 0, 0));
  const lastTelemetryEmitRef = useRef(0);
  const cameraTransitionRef = useRef<{
    active: boolean;
    targetOffset: Vector3;
  }>({
    active: false,
    targetOffset: new Vector3(...PRESET_OFFSETS.threeQuarter),
  });

  // Smoothly animate camera when preset or reset button is clicked
  useEffect(() => {
    const [ox, oy, oz] = PRESET_OFFSETS[cameraPreset];
    cameraTransitionRef.current = {
      active: true,
      targetOffset: new Vector3(ox, oy, oz),
    };
  }, [cameraPreset, cameraResetNonce]);

  // Reset car pose back to studio origin
  useEffect(() => {
    if (poseResetNonce === 0) return;
    kinematicsRef.current = { ...INITIAL_KINEMATICS_STATE };
    prevCarPosRef.current.set(0, 0, 0);
    if (vehicleRootRef.current) {
      vehicleRootRef.current.position.set(0, 0, 0);
      vehicleRootRef.current.rotation.set(0, 0, 0);
    }
    if (chassisBodyRef.current) {
      chassisBodyRef.current.rotation.set(0, 0, 0);
    }
    if (gridWrapperRef.current) {
      gridWrapperRef.current.position.set(0, 0, 0);
    }
    const [ox, oy, oz] = PRESET_OFFSETS[cameraPreset];
    if (controlsRef.current) {
      controlsRef.current.object.position.set(ox, oy, oz);
      controlsRef.current.target.set(0, 0.25, 0);
      controlsRef.current.update();
    }
    onTelemetryUpdate(
      extractTelemetry(kinematicsRef.current, commandedDirection, connected, emergencyStopped),
    );
  }, [poseResetNonce, cameraPreset, commandedDirection, connected, emergencyStopped, onTelemetryUpdate]);

  useFrame((state, delta) => {
    const k = kinematicsRef.current;
    stepVehicleKinematics(k, commandedDirection, connected, emergencyStopped, delta);

    if (vehicleRootRef.current) {
      vehicleRootRef.current.position.set(k.x, 0, k.z);
      vehicleRootRef.current.rotation.y = k.headingRad;
    }

    if (chassisBodyRef.current) {
      chassisBodyRef.current.rotation.x = k.chassisPitch;
      chassisBodyRef.current.rotation.z = k.chassisRoll;
    }

    if (flWheelRef.current) flWheelRef.current.rotation.x = -k.leftWheelAngle;
    if (rlWheelRef.current) rlWheelRef.current.rotation.x = -k.leftWheelAngle;
    if (frWheelRef.current) frWheelRef.current.rotation.x = -k.rightWheelAngle;
    if (rrWheelRef.current) rrWheelRef.current.rotation.x = -k.rightWheelAngle;

    const dx = k.x - prevCarPosRef.current.x;
    const dz = k.z - prevCarPosRef.current.z;
    if (controlsRef.current) {
      if (Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6) {
        controlsRef.current.target.x += dx;
        controlsRef.current.target.z += dz;
        controlsRef.current.object.position.x += dx;
        controlsRef.current.object.position.z += dz;
      }

      if (cameraTransitionRef.current.active) {
        const desiredPos = new Vector3(
          k.x + cameraTransitionRef.current.targetOffset.x,
          cameraTransitionRef.current.targetOffset.y,
          k.z + cameraTransitionRef.current.targetOffset.z,
        );
        const lerpAlpha = 1 - Math.exp(-9 * Math.min(delta, 0.05));
        controlsRef.current.object.position.lerp(desiredPos, lerpAlpha);
        controlsRef.current.target.lerp(new Vector3(k.x, 0.25, k.z), lerpAlpha);
        if (controlsRef.current.object.position.distanceTo(desiredPos) < 0.02) {
          controlsRef.current.object.position.copy(desiredPos);
          cameraTransitionRef.current.active = false;
        }
      }

      controlsRef.current.update();
    }
    prevCarPosRef.current.set(k.x, 0, k.z);

    if (gridWrapperRef.current) {
      gridWrapperRef.current.position.set(Math.round(k.x), 0, Math.round(k.z));
    }

    const now = state.clock.elapsedTime;
    if (now - lastTelemetryEmitRef.current >= 0.1) {
      lastTelemetryEmitRef.current = now;
      onTelemetryUpdate(extractTelemetry(k, commandedDirection, connected, emergencyStopped));
    }
  });

  const activeTurnLeft = connected && !emergencyStopped && commandedDirection === 'l';
  const activeTurnRight = connected && !emergencyStopped && commandedDirection === 'r';
  const activeForward = connected && !emergencyStopped && commandedDirection === 'f';
  const activeBackward = connected && !emergencyStopped && commandedDirection === 'b';

  const leftDriveState =
    !connected || emergencyStopped
      ? 'stop'
      : commandedDirection === 'b'
        ? 'reverse'
        : commandedDirection === 'f' || commandedDirection === 'r'
          ? 'forward'
          : 'stop';
  const rightDriveState =
    !connected || emergencyStopped
      ? 'stop'
      : commandedDirection === 'b'
        ? 'reverse'
        : commandedDirection === 'f' || commandedDirection === 'l'
          ? 'forward'
          : 'stop';

  return (
    <>
      <color attach="background" args={['#030816']} />
      <fog attach="fog" args={['#030816', 7, 19]} />

      {/* Studio Three-Point & Rim Lighting */}
      <ambientLight intensity={0.48} color="#cbd5e1" />
      <hemisphereLight args={['#38bdf8', '#020617', 0.5]} />
      <directionalLight
        castShadow
        position={[4.5, 6.5, 4.0]}
        intensity={2.0}
        color="#f8fafc"
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={0.5}
        shadow-camera-far={22}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
      />
      <directionalLight position={[-4.5, 3.0, -4.0]} intensity={1.0} color="#22d3ee" />
      <pointLight position={[0, 2.4, 3.5]} intensity={1.15} color="#3b82f6" />

      {/* Reflective Studio Floor & Tiled Robotics Grid */}
      <group ref={gridWrapperRef}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
          <planeGeometry args={[42, 42]} />
          <meshStandardMaterial color="#040b1c" roughness={0.42} metalness={0.58} />
        </mesh>
        <Grid
          position={[0, 0.001, 0]}
          args={[36, 36]}
          cellSize={0.5}
          cellThickness={0.6}
          cellColor="#0f294a"
          sectionSize={2}
          sectionThickness={1.15}
          sectionColor="#0891b2"
          fadeDistance={16}
          fadeStrength={1.5}
        />
      </group>

      {/* Robot Rover + Floor Vector Indicator */}
      <group ref={vehicleRootRef}>
        <ContactShadows
          position={[0, 0.004, 0]}
          opacity={0.62}
          scale={4}
          blur={1.8}
          far={1.5}
          color="#000000"
        />

        <RobotCarModel
          chassisBodyRef={chassisBodyRef}
          flWheelRef={flWheelRef}
          frWheelRef={frWheelRef}
          rlWheelRef={rlWheelRef}
          rrWheelRef={rrWheelRef}
          leftDriveState={leftDriveState}
          rightDriveState={rightDriveState}
          commandedDirection={commandedDirection}
          connected={connected}
          emergencyStopped={emergencyStopped}
        />

        {activeForward && (
          <mesh position={[0, 0.01, -1.25]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.07, 0.14, 3]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
          </mesh>
        )}
        {activeBackward && (
          <mesh position={[0, 0.01, 1.25]} rotation={[-Math.PI / 2, 0, Math.PI]}>
            <ringGeometry args={[0.07, 0.14, 3]} />
            <meshBasicMaterial color="#f59e0b" transparent opacity={0.85} />
          </mesh>
        )}
        {activeTurnLeft && (
          <mesh position={[-0.7, 0.01, -0.75]} rotation={[-Math.PI / 2, 0, Math.PI * 0.35]}>
            <ringGeometry args={[0.18, 0.25, 24, 1, 0, Math.PI * 0.65]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
          </mesh>
        )}
        {activeTurnRight && (
          <mesh position={[0.7, 0.01, -0.75]} rotation={[-Math.PI / 2, 0, Math.PI * 0.05]}>
            <ringGeometry args={[0.18, 0.25, 24, 1, 0, Math.PI * 0.65]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
          </mesh>
        )}
      </group>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={1.6}
        maxDistance={9.5}
        minPolarAngle={0.18}
        maxPolarAngle={Math.PI / 2 - 0.06}
        onStart={() => {
          cameraTransitionRef.current.active = false;
        }}
      />
    </>
  );
}
