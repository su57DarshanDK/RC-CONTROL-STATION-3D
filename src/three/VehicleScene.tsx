import { ContactShadows, Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Group, Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { ResolvedTheme } from '../hooks/useTheme';
import type { CameraPreset, MotorDirection, VehicleAnimationTelemetry } from '../types/controller';
import type { InspectableComponentId } from './componentSpecs';
import type { QualityProfile } from './renderQuality';
import { RobotCarModel } from './RobotCarModel';
import {
  INITIAL_KINEMATICS_STATE,
  extractTelemetry,
  stepVehicleKinematics,
  type VehicleKinematicsState,
} from './VehicleAnimation';

export interface RenderStats {
  fps: number;
  frameTimeMs: number;
}

interface VehicleSceneProps {
  commandedDirection: MotorDirection;
  connected: boolean;
  emergencyStopped: boolean;
  cameraPreset: CameraPreset;
  cameraResetNonce: number;
  poseResetNonce: number;
  theme: ResolvedTheme;
  quality: QualityProfile;
  selectedComponent: InspectableComponentId | null;
  onSelectComponent: (id: InspectableComponentId) => void;
  onClearSelection: () => void;
  onTelemetryUpdate: (telemetry: VehicleAnimationTelemetry) => void;
  onRenderStatsUpdate: (stats: RenderStats) => void;
}

const PRESET_OFFSETS: Record<CameraPreset, [number, number, number]> = {
  threeQuarter: [1.82, 1.26, 1.98],
  front: [0, 0.85, -2.25],
  rear: [0, 0.92, 2.25],
  left: [-2.35, 0.92, 0],
  right: [2.35, 0.92, 0],
  top: [0, 2.95, 0.28],
};

export function VehicleScene({
  commandedDirection,
  connected,
  emergencyStopped,
  cameraPreset,
  cameraResetNonce,
  poseResetNonce,
  theme,
  quality,
  selectedComponent,
  onSelectComponent,
  onClearSelection,
  onTelemetryUpdate,
  onRenderStatsUpdate,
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
  const fpsWindowRef = useRef({ frames: 0, startPerfMs: 0 });
  const cameraTransitionRef = useRef<{
    active: boolean;
    targetOffset: Vector3;
  }>({
    active: false,
    targetOffset: new Vector3(...PRESET_OFFSETS.threeQuarter),
  });

  // Reset FPS window when switching quality mode so sample reflects current mode accurately
  useEffect(() => {
    fpsWindowRef.current = { frames: 0, startPerfMs: 0 };
  }, [quality.mode]);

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
      controlsRef.current.target.set(0, 0.3, 0);
      controlsRef.current.update();
    }
    onTelemetryUpdate(
      extractTelemetry(kinematicsRef.current, commandedDirection, connected, emergencyStopped),
    );
  }, [poseResetNonce, cameraPreset, commandedDirection, connected, emergencyStopped, onTelemetryUpdate]);

  // Restore cursor on unmount if a mesh was hovered
  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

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
        controlsRef.current.target.lerp(new Vector3(k.x, 0.3, k.z), lerpAlpha);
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

    const nowClock = state.clock.elapsedTime;
    if (nowClock - lastTelemetryEmitRef.current >= 0.1) {
      lastTelemetryEmitRef.current = nowClock;
      onTelemetryUpdate(extractTelemetry(k, commandedDirection, connected, emergencyStopped));
    }

    // Measure actual requestAnimationFrame / useFrame cadence over 1-second windows (never fake FPS)
    const nowPerf = performance.now();
    const win = fpsWindowRef.current;
    win.frames += 1;
    if (win.startPerfMs === 0) {
      win.startPerfMs = nowPerf;
    } else {
      const elapsedMs = nowPerf - win.startPerfMs;
      if (elapsedMs >= 1000) {
        const measuredFps = Math.round((win.frames * 1000) / elapsedMs);
        const avgFrameMs = Number((elapsedMs / win.frames).toFixed(1));
        onRenderStatsUpdate({ fps: measuredFps, frameTimeMs: avgFrameMs });
        win.frames = 0;
        win.startPerfMs = nowPerf;
      }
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

  const isDark = theme === 'dark';
  const bgColor = isDark ? '#171A1E' : '#E7E6E0';
  const floorColor = isDark ? '#1D2227' : '#F2F1ED';
  const gridCellColor = isDark ? '#2B323A' : '#D5D5CF';
  const gridSectionColor = isDark ? '#45505C' : '#B2B1A8';

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return;
    onClearSelection();
  };

  return (
    <>
      <color attach="background" args={[bgColor]} />
      <fog attach="fog" args={[bgColor, 8.5, 22]} />

      {/* Offline Procedural Softbox Environment Reflections (Zero CDN dependency) */}
      <Environment resolution={quality.envResolution} frames={1}>
        <Lightformer
          form="rect"
          intensity={isDark ? 1.55 : 2.05}
          color="#FFFFFF"
          position={[0, 5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[10, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={isDark ? 1.2 : 1.35}
          color="#F5F7FA"
          position={[4.5, 2.2, 2.5]}
          rotation={[0, -Math.PI / 2.6, 0]}
          scale={[6, 2.8, 1]}
        />
        <Lightformer
          form="rect"
          intensity={isDark ? 1.1 : 1.05}
          color="#E6ECF2"
          position={[-4.5, 2.2, -2.5]}
          rotation={[0, Math.PI / 2.6, 0]}
          scale={[6, 2.8, 1]}
        />
        <Lightformer
          form="ring"
          intensity={isDark ? 0.9 : 0.7}
          color="#FFFFFF"
          position={[0, 3.2, -5.5]}
          scale={[4, 4, 1]}
        />
      </Environment>

      {/* Dual-Theme Studio Key, Fill & Rim Lights */}
      {isDark ? (
        <>
          <ambientLight intensity={0.34} color="#E6E9EE" />
          <hemisphereLight args={['#CBD5E1', '#14171A', 0.42]} />
          <directionalLight
            castShadow
            position={[3.8, 6.2, 3.4]}
            intensity={2.05}
            color="#F7F9FC"
            shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
            shadow-bias={-0.0003}
            shadow-normalBias={0.018}
            shadow-camera-near={0.5}
            shadow-camera-far={18}
            shadow-camera-left={-2.8}
            shadow-camera-right={2.8}
            shadow-camera-top={2.8}
            shadow-camera-bottom={-2.8}
          />
          <directionalLight position={[-4.2, 3.0, -3.2]} intensity={0.95} color="#CBD5E1" />
          <directionalLight position={[0.4, 3.4, -4.6]} intensity={1.25} color="#EEF2F6" />
        </>
      ) : (
        <>
          <ambientLight intensity={0.68} color="#FFFFFF" />
          <hemisphereLight args={['#FFFFFF', '#D5D5CF', 0.62]} />
          <directionalLight
            castShadow
            position={[4.0, 6.5, 3.8]}
            intensity={1.95}
            color="#FFFAF2"
            shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
            shadow-bias={-0.0003}
            shadow-normalBias={0.018}
            shadow-camera-near={0.5}
            shadow-camera-far={18}
            shadow-camera-left={-2.8}
            shadow-camera-right={2.8}
            shadow-camera-top={2.8}
            shadow-camera-bottom={-2.8}
          />
          <directionalLight position={[-4.2, 3.2, -3.4]} intensity={0.85} color="#EFF3F7" />
          <directionalLight position={[0, 3.0, -4.4]} intensity={0.58} color="#FFFFFF" />
        </>
      )}

      {/* Architectural Studio Floor & Engineering Reference Grid */}
      <group ref={gridWrapperRef}>
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.004, 0]}
          receiveShadow
          onClick={handleFloorClick}
        >
          <planeGeometry args={[42, 42]} />
          <meshStandardMaterial
            color={floorColor}
            roughness={isDark ? 0.86 : 0.92}
            metalness={isDark ? 0.1 : 0.03}
          />
        </mesh>
        <Grid
          position={[0, 0.001, 0]}
          args={[36, 36]}
          cellSize={0.5}
          cellThickness={0.55}
          cellColor={gridCellColor}
          sectionSize={2}
          sectionThickness={1.05}
          sectionColor={gridSectionColor}
          fadeDistance={16}
          fadeStrength={1.5}
        />
      </group>

      {/* Robot Rover + Static Grounded Contact Shadow + Floor Command Cue */}
      <group ref={vehicleRootRef}>
        {quality.contactShadows && (
          <ContactShadows
            position={[0, 0.003, 0]}
            opacity={isDark ? 0.62 : 0.42}
            scale={3.8}
            blur={1.8}
            far={1.4}
            resolution={quality.contactShadowResolution}
            frames={1}
            color={isDark ? '#050709' : '#1C2025'}
          />
        )}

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
          quality={quality}
          selectedComponent={selectedComponent}
          onSelectComponent={onSelectComponent}
        />

        {activeForward && (
          <mesh position={[0, 0.01, -1.12]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.06, 0.125, 3]} />
            <meshBasicMaterial color="#D97736" transparent opacity={0.9} />
          </mesh>
        )}
        {activeBackward && (
          <mesh position={[0, 0.01, 1.12]} rotation={[-Math.PI / 2, 0, Math.PI]}>
            <ringGeometry args={[0.06, 0.125, 3]} />
            <meshBasicMaterial color="#B88732" transparent opacity={0.9} />
          </mesh>
        )}
        {activeTurnLeft && (
          <mesh position={[-0.64, 0.01, -0.68]} rotation={[-Math.PI / 2, 0, Math.PI * 0.35]}>
            <ringGeometry args={[0.16, 0.23, 24, 1, 0, Math.PI * 0.65]} />
            <meshBasicMaterial color="#D97736" transparent opacity={0.9} />
          </mesh>
        )}
        {activeTurnRight && (
          <mesh position={[0.64, 0.01, -0.68]} rotation={[-Math.PI / 2, 0, Math.PI * 0.05]}>
            <ringGeometry args={[0.16, 0.23, 24, 1, 0, Math.PI * 0.65]} />
            <meshBasicMaterial color="#D97736" transparent opacity={0.9} />
          </mesh>
        )}
      </group>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={1.25}
        maxDistance={8.0}
        minPolarAngle={0.18}
        maxPolarAngle={Math.PI / 2 - 0.06}
        onStart={() => {
          cameraTransitionRef.current.active = false;
        }}
      />
    </>
  );
}
