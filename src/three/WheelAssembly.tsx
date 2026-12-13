import type { RefObject } from 'react';
import type { Group } from 'three';
import type { WheelDriveState } from '../types/controller';

interface WheelAssemblyProps {
  /** Local axle mount point along the chassis outer edge (axle sits at y=0 in local space) */
  position: [number, number, number];
  side: 'left' | 'right';
  wheelRef: RefObject<Group | null>;
  driveState: WheelDriveState;
}

const TREAD_INDICES = Array.from({ length: 16 }, (_, idx) => idx);
const SPOKE_INDICES = [0, 1, 2, 3, 4, 5];

/**
 * High-fidelity 4WD TT wheel & yellow geared DC motor assembly.
 * Mounted flush against the lower chassis edge with L-brackets, M3 fasteners,
 * motor copper tabs, and multi-lug rubber tire profile.
 */
export function WheelAssembly({ position, side, wheelRef, driveState }: WheelAssemblyProps) {
  const isLeft = side === 'left';
  const sign = isLeft ? -1 : 1;

  const indicatorColor =
    driveState === 'forward'
      ? '#32805B'
      : driveState === 'reverse'
        ? '#D97736'
        : '#525860';
  const indicatorEmissive = driveState === 'stop' ? 0 : 0.7;

  return (
    <group position={position}>
      {/* Vertical Steel / Anodized L-Bracket clamping TT gearbox flush to lower deck */}
      <group position={[sign * -0.055, 0.012, 0]}>
        {/* Outer vertical bracket wall */}
        <mesh castShadow receiveShadow position={[0, 0.008, 0.082]}>
          <boxGeometry args={[0.075, 0.148, 0.016]} />
          <meshStandardMaterial color="#3A4048" roughness={0.4} metalness={0.78} />
        </mesh>
        {/* Inner vertical bracket wall */}
        <mesh castShadow receiveShadow position={[0, 0.008, -0.082]}>
          <boxGeometry args={[0.075, 0.148, 0.016]} />
          <meshStandardMaterial color="#3A4048" roughness={0.4} metalness={0.78} />
        </mesh>
        {/* Upper mounting flange sitting flush beneath lower deck bottom (y = +0.065) */}
        <mesh castShadow position={[0, 0.074, 0]}>
          <boxGeometry args={[0.085, 0.014, 0.184]} />
          <meshStandardMaterial color="#464D56" roughness={0.38} metalness={0.8} />
        </mesh>
        {/* Horizontal through-bolt heads clamping gearbox */}
        {[-0.032, 0.032].map((yOff, i) => (
          <mesh key={i} position={[0, yOff, 0.092]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.011, 0.011, 0.008, 8]} />
            <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
          </mesh>
        ))}
      </group>

      {/* Yellow TT Geared DC Motor Housing (inward from chassis edge) */}
      <group position={[sign * -0.095, 0, 0]}>
        {/* Main yellow polycarbonate reduction gearbox block */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.21, 0.128, 0.148]} />
          <meshStandardMaterial color="#E2A914" roughness={0.38} metalness={0.06} />
        </mesh>

        {/* Output stage stepped boss near wheel shaft */}
        <mesh castShadow position={[sign * 0.075, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.072, 0.072, 0.065, 20]} />
          <meshStandardMaterial color="#E2A914" roughness={0.38} metalness={0.06} />
        </mesh>

        {/* Molded seam retaining collar */}
        <mesh position={[sign * -0.03, 0, 0]}>
          <boxGeometry args={[0.018, 0.136, 0.156]} />
          <meshStandardMaterial color="#C8930E" roughness={0.46} metalness={0.08} />
        </mesh>

        {/* Cylindrical brushed aluminum 130-series DC motor can */}
        <mesh castShadow receiveShadow position={[sign * -0.175, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.056, 0.056, 0.155, 20]} />
          <meshStandardMaterial color="#CFD4DA" roughness={0.25} metalness={0.9} />
        </mesh>

        {/* Motor magnetic flux sleeve ring */}
        <mesh position={[sign * -0.17, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.058, 0.058, 0.07, 20]} />
          <meshStandardMaterial color="#B8BEC6" roughness={0.3} metalness={0.86} />
        </mesh>

        {/* Black nylon endbell cap */}
        <mesh position={[sign * -0.255, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.054, 0.054, 0.024, 18]} />
          <meshStandardMaterial color="#1F2429" roughness={0.62} metalness={0.08} />
        </mesh>

        {/* Copper motor solder tabs */}
        {[-0.022, 0.022].map((zTab, i) => (
          <mesh key={i} position={[sign * -0.268, 0.018, zTab]}>
            <boxGeometry args={[0.018, 0.022, 0.008]} />
            <meshStandardMaterial color="#C87E32" roughness={0.28} metalness={0.88} />
          </mesh>
        ))}

        {/* Recessed subtle motor drive state indicator on outer gearbox edge */}
        <mesh position={[sign * 0.035, 0, 0.076]}>
          <boxGeometry args={[0.068, 0.014, 0.006]} />
          <meshStandardMaterial
            color={indicatorColor}
            emissive={indicatorColor}
            emissiveIntensity={indicatorEmissive}
            roughness={0.35}
          />
        </mesh>

        {/* White molded nylon double-flat TT output shaft extending outward to wheel */}
        <mesh position={[sign * 0.185, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.023, 0.023, 0.16, 12]} />
          <meshStandardMaterial color="#EFECE4" roughness={0.42} metalness={0.04} />
        </mesh>
      </group>

      {/* Rotating Wheel Assembly (tire outer radius = 0.22 touching ground at y = 0) */}
      <group ref={wheelRef} position={[sign * 0.14, 0, 0]}>
        {/* Main molded EPDM black rubber tire body */}
        <mesh castShadow receiveShadow rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.204, 0.204, 0.148, 32]} />
          <meshStandardMaterial color="#1A1D22" roughness={0.92} metalness={0.04} />
        </mesh>

        {/* Beveled rounded tire shoulder rings (outer + inner sidewall profiles) */}
        {[-0.066, 0.066].map((xRing, idx) => (
          <mesh
            key={idx}
            castShadow
            receiveShadow
            position={[xRing, 0, 0]}
            rotation={[0, Math.PI / 2, 0]}
          >
            <torusGeometry args={[0.188, 0.017, 10, 32]} />
            <meshStandardMaterial color="#1F2329" roughness={0.86} metalness={0.06} />
          </mesh>
        ))}

        {/* Inner wheel dish */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.156, 0.156, 0.152, 24]} />
          <meshStandardMaterial color="#252A30" roughness={0.58} metalness={0.22} />
        </mesh>

        {/* Yellow ABS TT wheel hub & outer flange */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.132, 0.132, 0.158, 24]} />
          <meshStandardMaterial color="#E2A914" roughness={0.36} metalness={0.12} />
        </mesh>

        {/* Recessed spoke cutout backing to create depth */}
        <mesh position={[sign * 0.072, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.108, 0.108, 0.018, 24]} />
          <meshStandardMaterial color="#252A30" roughness={0.55} metalness={0.2} />
        </mesh>

        {/* Central molded hub boss + stainless steel axle retaining screw */}
        <mesh position={[sign * 0.079, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.036, 0.04, 0.016, 16]} />
          <meshStandardMaterial color="#E2A914" roughness={0.35} metalness={0.14} />
        </mesh>
        <mesh position={[sign * 0.088, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.016, 0.016, 0.008, 6]} />
          <meshStandardMaterial color="#CFD4DA" roughness={0.2} metalness={0.94} />
        </mesh>

        {/* 6 yellow ABS structural wheel spokes */}
        {SPOKE_INDICES.map((idx) => {
          const angle = (idx * Math.PI * 2) / 6;
          return (
            <group key={idx} rotation={[angle, 0, 0]}>
              <mesh position={[sign * 0.076, 0.068, 0]}>
                <boxGeometry args={[0.014, 0.078, 0.022]} />
                <meshStandardMaterial color="#E2A914" roughness={0.36} metalness={0.12} />
              </mesh>
            </group>
          );
        })}

        {/* 16 staggered chevron/block rubber tread ribs around circumference */}
        {TREAD_INDICES.map((idx) => {
          const angle = (idx * Math.PI * 2) / 16;
          const staggerOffset = idx % 2 === 0 ? -0.028 : 0.028;
          return (
            <group key={idx} rotation={[angle, 0, 0]}>
              <mesh castShadow receiveShadow position={[staggerOffset, 0.212, 0]}>
                <boxGeometry args={[0.082, 0.016, 0.032]} />
                <meshStandardMaterial color="#14171B" roughness={0.95} metalness={0.02} />
              </mesh>
              <mesh castShadow receiveShadow position={[-staggerOffset * 1.4, 0.21, 0]}>
                <boxGeometry args={[0.044, 0.014, 0.026]} />
                <meshStandardMaterial color="#14171B" roughness={0.95} metalness={0.02} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}
