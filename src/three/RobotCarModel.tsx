import type { RefObject } from 'react';
import type { Group } from 'three';
import type { MotorDirection, WheelDriveState } from '../types/controller';
import { WheelAssembly } from './WheelAssembly';

interface RobotCarModelProps {
  chassisBodyRef: RefObject<Group | null>;
  flWheelRef: RefObject<Group | null>;
  frWheelRef: RefObject<Group | null>;
  rlWheelRef: RefObject<Group | null>;
  rrWheelRef: RefObject<Group | null>;
  leftDriveState: WheelDriveState;
  rightDriveState: WheelDriveState;
  commandedDirection: MotorDirection;
  connected: boolean;
  emergencyStopped: boolean;
}

/**
 * Detailed 3D 4WD robot rover matching the ESP32-S3 + L298N + 4 TT DC motor hardware.
 * Local forward direction points along -Z.
 */
export function RobotCarModel({
  chassisBodyRef,
  flWheelRef,
  frWheelRef,
  rlWheelRef,
  rrWheelRef,
  leftDriveState,
  rightDriveState,
  commandedDirection,
  connected,
  emergencyStopped,
}: RobotCarModelProps) {
  const statusLedColor = emergencyStopped
    ? '#ef4444'
    : !connected
      ? '#475569'
      : commandedDirection === 's'
        ? '#10b981'
        : '#22d3ee';

  const statusLedIntensity = !connected ? 0.2 : emergencyStopped ? 2.8 : 2.1;

  const tailLightColor =
    emergencyStopped || commandedDirection === 's'
      ? '#ef4444'
      : commandedDirection === 'b'
        ? '#f59e0b'
        : '#7f1d1d';
  const tailLightIntensity =
    emergencyStopped || commandedDirection === 's' || commandedDirection === 'b' ? 1.9 : 0.4;

  return (
    <group>
      {/* Four Independent Wheel + Yellow Motor Assemblies */}
      <WheelAssembly
        position={[-0.64, 0.22, -0.58]}
        side="left"
        wheelRef={flWheelRef}
        driveState={leftDriveState}
      />
      <WheelAssembly
        position={[0.64, 0.22, -0.58]}
        side="right"
        wheelRef={frWheelRef}
        driveState={rightDriveState}
      />
      <WheelAssembly
        position={[-0.64, 0.22, 0.58]}
        side="left"
        wheelRef={rlWheelRef}
        driveState={leftDriveState}
      />
      <WheelAssembly
        position={[0.64, 0.22, 0.58]}
        side="right"
        wheelRef={rrWheelRef}
        driveState={rightDriveState}
      />

      {/* Sprung Dual-Deck Chassis & Electronics */}
      <group ref={chassisBodyRef}>
        {/* Lower Chassis Plate */}
        <mesh castShadow receiveShadow position={[0, 0.22, 0]}>
          <boxGeometry args={[0.84, 0.045, 1.56]} />
          <meshStandardMaterial color="#0f172a" roughness={0.32} metalness={0.82} />
        </mesh>

        {/* Cyan Side Accent Rails */}
        {[-0.425, 0.425].map((xPos, idx) => (
          <mesh key={idx} position={[xPos, 0.22, 0]}>
            <boxGeometry args={[0.018, 0.026, 1.48]} />
            <meshStandardMaterial
              color="#0284c7"
              emissive="#0ea5e9"
              emissiveIntensity={connected && !emergencyStopped ? 0.7 : 0.15}
              roughness={0.25}
              metalness={0.6}
            />
          </mesh>
        ))}

        {/* Front Bumper & Headlight Assembly (-Z) */}
        <group position={[0, 0.23, -0.82]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.92, 0.09, 0.1]} />
            <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.68} />
          </mesh>
          {[-0.28, 0.28].map((xPos, idx) => (
            <group key={idx} position={[xPos, 0.01, -0.052]}>
              <mesh>
                <boxGeometry args={[0.16, 0.036, 0.014]} />
                <meshStandardMaterial
                  color="#e0f2fe"
                  emissive="#38bdf8"
                  emissiveIntensity={connected ? 2.4 : 0.3}
                />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.052, 0.01]}>
            <boxGeometry args={[0.32, 0.012, 0.035]} />
            <meshStandardMaterial
              color="#22d3ee"
              emissive="#22d3ee"
              emissiveIntensity={commandedDirection === 'f' ? 2.4 : 0.6}
            />
          </mesh>
        </group>

        {/* Rear Bumper & Brake/Reverse Light Bar (+Z) */}
        <group position={[0, 0.23, 0.82]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.9, 0.085, 0.09]} />
            <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.68} />
          </mesh>
          <mesh position={[0, 0.008, 0.048]}>
            <boxGeometry args={[0.62, 0.032, 0.014]} />
            <meshStandardMaterial
              color={tailLightColor}
              emissive={tailLightColor}
              emissiveIntensity={tailLightIntensity}
            />
          </mesh>
        </group>

        {/* Brass Standoffs */}
        {[
          [-0.33, 0.33, -0.54],
          [0.33, 0.33, -0.54],
          [-0.33, 0.33, 0.54],
          [0.33, 0.33, 0.54],
        ].map(([x, y, z], idx) => (
          <mesh key={idx} castShadow position={[x, y, z]}>
            <cylinderGeometry args={[0.022, 0.022, 0.19, 12]} />
            <meshStandardMaterial color="#d97706" roughness={0.28} metalness={0.88} />
          </mesh>
        ))}

        {/* Li-Ion Battery Pack */}
        <group position={[0, 0.295, 0.34]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.48, 0.1, 0.38]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.42} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0.052, 0]}>
            <boxGeometry args={[0.5, 0.012, 0.1]} />
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </mesh>
        </group>

        {/* Upper Electronics Deck */}
        <mesh castShadow receiveShadow position={[0, 0.43, 0]}>
          <boxGeometry args={[0.78, 0.032, 1.38]} />
          <meshStandardMaterial color="#111827" roughness={0.26} metalness={0.6} />
        </mesh>

        {/* L298N HW-095 Motor Driver Module (Red PCB + Multi-Fin Heatsink + Power LED) */}
        <group position={[0, 0.46, 0.22]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.38, 0.022, 0.38]} />
            <meshStandardMaterial color="#b91c1c" roughness={0.4} metalness={0.22} />
          </mesh>
          {/* Multi-fin black heatsink */}
          {[-0.075, -0.025, 0.025, 0.075].map((xFin, idx) => (
            <mesh key={idx} castShadow position={[xFin, 0.068, 0.06]}>
              <boxGeometry args={[0.026, 0.115, 0.14]} />
              <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.85} />
            </mesh>
          ))}
          <mesh castShadow position={[0, 0.024, 0.06]}>
            <boxGeometry args={[0.19, 0.028, 0.14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.85} />
          </mesh>
          {/* Blue terminal blocks */}
          {[-0.14, 0.14].map((xPos, idx) => (
            <mesh key={idx} position={[xPos, 0.04, 0]}>
              <boxGeometry args={[0.07, 0.055, 0.16]} />
              <meshStandardMaterial color="#0284c7" roughness={0.48} />
            </mesh>
          ))}
          {/* Illuminated L298N Red Power LED */}
          <mesh position={[-0.09, 0.022, -0.11]}>
            <sphereGeometry args={[0.015, 10, 10]} />
            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.9} />
          </mesh>
        </group>

        {/* Jumper Wire Harness (GPIO 4-9 between ESP32-S3 and L298N) */}
        <group position={[0, 0.455, -0.06]}>
          {[-0.06, -0.036, -0.012, 0.012, 0.036, 0.06].map((xWire, idx) => (
            <mesh key={idx} position={[xWire, 0.012, 0]}>
              <boxGeometry args={[0.012, 0.012, 0.22]} />
              <meshStandardMaterial
                color={['#38bdf8', '#22c55e', '#eab308', '#f97316', '#a855f7', '#ec4899'][idx]}
                roughness={0.45}
              />
            </mesh>
          ))}
        </group>

        {/* ESP32-S3 Mini Controller Module */}
        <group position={[0, 0.46, -0.34]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.26, 0.02, 0.38]} />
            <meshStandardMaterial color="#1e1b4b" roughness={0.38} metalness={0.38} />
          </mesh>
          {/* Gold GPIO pin rails */}
          {[-0.105, 0.105].map((xPin, idx) => (
            <mesh key={idx} position={[xPin, 0.014, 0]}>
              <boxGeometry args={[0.022, 0.01, 0.32]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.25} metalness={0.9} />
            </mesh>
          ))}
          {/* RF Shield Can */}
          <mesh castShadow position={[0, 0.028, -0.05]}>
            <boxGeometry args={[0.17, 0.036, 0.16]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.92} />
          </mesh>
          {/* USB-C Port */}
          <mesh position={[0, 0.024, 0.16]}>
            <boxGeometry args={[0.08, 0.028, 0.06]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.24} metalness={0.9} />
          </mesh>
          {/* Live Telemetry Status Beacon */}
          <mesh position={[0.08, 0.025, 0.1]}>
            <sphereGeometry args={[0.02, 12, 12]} />
            <meshStandardMaterial
              color={statusLedColor}
              emissive={statusLedColor}
              emissiveIntensity={statusLedIntensity}
            />
          </mesh>
        </group>

        {/* Front Sensor Housing Accent */}
        <group position={[0, 0.48, -0.62]}>
          <mesh castShadow>
            <boxGeometry args={[0.36, 0.075, 0.05]} />
            <meshStandardMaterial color="#0284c7" roughness={0.35} metalness={0.45} />
          </mesh>
          {[-0.09, 0.09].map((xPos, idx) => (
            <mesh key={idx} position={[xPos, 0, -0.04]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.052, 0.052, 0.05, 18]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.88} />
            </mesh>
          ))}
        </group>

        {/* Underbody Ambient Glow */}
        <mesh position={[0, 0.185, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.7, 1.3]} />
          <meshBasicMaterial
            color={emergencyStopped ? '#ef4444' : '#22d3ee'}
            transparent
            opacity={connected ? 0.13 : 0.03}
          />
        </mesh>
      </group>
    </group>
  );
}
