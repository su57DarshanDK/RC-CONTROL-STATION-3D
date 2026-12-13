import type { RefObject } from 'react';
import type { Group } from 'three';
import type { WheelDriveState } from '../types/controller';

interface WheelAssemblyProps {
  position: [number, number, number];
  side: 'left' | 'right';
  wheelRef: RefObject<Group | null>;
  driveState: WheelDriveState;
}

/**
 * Detailed 4WD wheel + hub + visible yellow TT geared motor + suspension-like mount arm.
 */
export function WheelAssembly({ position, side, wheelRef, driveState }: WheelAssemblyProps) {
  const isLeft = side === 'left';
  const sign = isLeft ? -1 : 1;

  const indicatorColor =
    driveState === 'forward'
      ? '#22d3ee'
      : driveState === 'reverse'
        ? '#f59e0b'
        : '#334155';
  const indicatorEmissive = driveState === 'stop' ? 0 : 1.5;

  return (
    <group position={position}>
      {/* Suspension-like Aluminum Rocker Arm & Coil Strut linking chassis to motor mount */}
      <group position={[sign * -0.22, 0.08, 0]}>
        <mesh castShadow position={[sign * -0.04, 0.01, 0]} rotation={[0, 0, sign * -0.35]}>
          <boxGeometry args={[0.16, 0.025, 0.05]} />
          <meshStandardMaterial color="#64748b" roughness={0.32} metalness={0.85} />
        </mesh>
        {/* Shock collar */}
        <mesh position={[sign * -0.05, 0.045, 0]} rotation={[0, 0, sign * -0.25]}>
          <cylinderGeometry args={[0.022, 0.022, 0.08, 12]} />
          <meshStandardMaterial color="#0ea5e9" roughness={0.28} metalness={0.75} />
        </mesh>
      </group>

      {/* Visible Yellow TT Geared DC Motor Housing mounted inboard of wheel */}
      <group position={[sign * -0.22, 0, 0]}>
        {/* Main yellow gearbox body */}
        <mesh castShadow receiveShadow position={[sign * 0.04, 0, 0]}>
          <boxGeometry args={[0.24, 0.14, 0.16]} />
          <meshStandardMaterial color="#eab308" roughness={0.36} metalness={0.14} />
        </mesh>

        {/* Gearbox mounting bracket + screws */}
        <mesh position={[sign * 0.02, 0, 0]}>
          <boxGeometry args={[0.04, 0.16, 0.175]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.7} />
        </mesh>

        {/* Cylindrical DC motor can */}
        <mesh castShadow receiveShadow position={[sign * -0.1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.055, 0.055, 0.15, 18]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.24} metalness={0.88} />
        </mesh>

        {/* Endbell plastic cap */}
        <mesh position={[sign * -0.175, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.053, 0.053, 0.026, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.6} />
        </mesh>

        {/* Motor drive state LED indicator */}
        <mesh position={[sign * 0.04, 0.074, 0]}>
          <boxGeometry args={[0.095, 0.012, 0.036]} />
          <meshStandardMaterial
            color={indicatorColor}
            emissive={indicatorColor}
            emissiveIntensity={indicatorEmissive}
          />
        </mesh>

        {/* White double-flat output shaft */}
        <mesh position={[sign * 0.19, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.024, 0.024, 0.12, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.38} />
        </mesh>
      </group>

      {/* Rotating Wheel & Rim Hub */}
      <group ref={wheelRef} position={[sign * 0.06, 0, 0]}>
        {/* Black rubber tire */}
        <mesh castShadow receiveShadow rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.22, 0.22, 0.15, 32]} />
          <meshStandardMaterial color="#0f172a" roughness={0.88} metalness={0.06} />
        </mesh>

        {/* Outer sidewall ring */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.17, 0.17, 0.156, 24]} />
          <meshStandardMaterial color="#1e293b" roughness={0.55} metalness={0.25} />
        </mesh>

        {/* Yellow wheel hub */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.12, 0.12, 0.162, 18]} />
          <meshStandardMaterial color="#eab308" roughness={0.32} metalness={0.32} />
        </mesh>

        {/* Center metallic cap */}
        <mesh position={[sign * 0.082, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.042, 0.042, 0.016, 14]} />
          <meshStandardMaterial color="#0ea5e9" roughness={0.22} metalness={0.8} />
        </mesh>

        {/* 5 spokes + tread blocks for crisp visual wheel rotation */}
        {[0, 1, 2, 3, 4].map((idx) => {
          const angle = (idx * Math.PI * 2) / 5;
          return (
            <group key={idx} rotation={[angle, 0, 0]}>
              <mesh position={[sign * 0.078, 0.07, 0]}>
                <boxGeometry args={[0.015, 0.09, 0.024]} />
                <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.5} />
              </mesh>
              <mesh castShadow position={[0, 0.22, 0]}>
                <boxGeometry args={[0.145, 0.016, 0.036]} />
                <meshStandardMaterial color="#020617" roughness={0.95} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}
