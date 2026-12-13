import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import {
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
  type DataTexture,
  type Group,
  type InstancedMesh,
} from 'three';
import type { WheelDriveState } from '../types/controller';
import type { QualityProfile } from './renderQuality';

interface WheelAssemblyProps {
  /** Local axle mount point along the chassis outer edge (axle sits at y=0 in local space) */
  position: [number, number, number];
  side: 'left' | 'right';
  wheelRef: RefObject<Group | null>;
  driveState: WheelDriveState;
  quality: QualityProfile;
  rubberGrainTex: DataTexture;
  brushedMetalTex: DataTexture;
}

const SPOKE_INDICES = [0, 1, 2, 3, 4, 5];

/**
 * Photorealistic 4WD TT wheel & geared DC motor digital twin assembly:
 * - LatheGeometry profiled EPDM rubber tire with curved sidewalls
 * - InstancedMesh staggered chamfered tread blocks
 * - Clearcoat-finished yellow ABS 6-spoke TT hub with stainless center screw & washer
 * - Beveled two-stage yellow TT gearbox with steel T-bracket, M3 bolts, washers, and hex nuts
 * - Racetrack-profile brushed steel 130-series motor can with copper solder tabs
 */
export function WheelAssembly({
  position,
  side,
  wheelRef,
  driveState,
  quality,
  rubberGrainTex,
  brushedMetalTex,
}: WheelAssemblyProps) {
  const isLeft = side === 'left';
  const sign = isLeft ? -1 : 1;
  const treadInstancedRef = useRef<InstancedMesh | null>(null);

  const indicatorColor =
    driveState === 'forward'
      ? '#32805B'
      : driveState === 'reverse'
        ? '#D97736'
        : '#525860';
  const indicatorEmissive = driveState === 'stop' ? 0 : 0.65;

  const { tireLatheGeom, treadLugGeom, gearboxGeom, motorCanGeom, spokeGeom } = useMemo(() => {
    // 1. Spun rubber carcass cross-section: radius = 0.207, full width = 0.156 (with lugs -> R=0.220 touching y=0)
    const tireProfile = [
      new Vector2(0.132, -0.068),
      new Vector2(0.156, -0.077),
      new Vector2(0.184, -0.076),
      new Vector2(0.201, -0.066),
      new Vector2(0.207, -0.045),
      new Vector2(0.209, 0),
      new Vector2(0.207, 0.045),
      new Vector2(0.201, 0.066),
      new Vector2(0.184, 0.076),
      new Vector2(0.156, 0.077),
      new Vector2(0.132, 0.068),
    ];
    const tireLathe = new LatheGeometry(tireProfile, quality.tireRadialSegments);

    // 2. Trapezoidal beveled off-road rubber tread lug
    const lugShape = new Shape();
    lugShape.moveTo(-0.036, -0.011);
    lugShape.lineTo(0.036, -0.011);
    lugShape.lineTo(0.03, 0.011);
    lugShape.lineTo(-0.03, 0.011);
    lugShape.closePath();
    const lug = new ExtrudeGeometry(lugShape, {
      depth: 0.011,
      bevelEnabled: true,
      bevelThickness: 0.0025,
      bevelSize: 0.0025,
      bevelSegments: quality.bevelSegments,
    });
    lug.center();

    // 3. Beveled yellow TT gearbox silhouette extruded along Z (thickness = 0.144)
    const gbShape = new Shape();
    gbShape.moveTo(-0.105, -0.056);
    gbShape.lineTo(0.055, -0.056);
    gbShape.quadraticCurveTo(0.105, -0.056, 0.105, 0);
    gbShape.quadraticCurveTo(0.105, 0.056, 0.055, 0.056);
    gbShape.lineTo(-0.105, 0.056);
    gbShape.closePath();
    const gb = new ExtrudeGeometry(gbShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: quality.bevelSegments,
    });
    gb.center();

    // 4. Racetrack / double-flat 130-series brushed motor steel can extruded along X (length = 0.15)
    const canShape = new Shape();
    const rx = 0.053;
    const ry = 0.044;
    canShape.moveTo(-rx * 0.72, -ry);
    canShape.lineTo(rx * 0.72, -ry);
    canShape.absarc(rx * 0.72, 0, ry, -Math.PI / 2, Math.PI / 2, false);
    canShape.lineTo(-rx * 0.72, ry);
    canShape.absarc(-rx * 0.72, 0, ry, Math.PI / 2, (Math.PI * 3) / 2, false);
    const can = new ExtrudeGeometry(canShape, {
      depth: 0.148,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: quality.bevelSegments,
    });
    can.center();

    // 5. Sculpted tapered rim spoke extruded along X
    const spShape = new Shape();
    spShape.moveTo(-0.012, 0);
    spShape.lineTo(0.012, 0);
    spShape.lineTo(0.0085, 0.088);
    spShape.lineTo(-0.0085, 0.088);
    spShape.closePath();
    const sp = new ExtrudeGeometry(spShape, {
      depth: 0.011,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 1,
    });
    sp.center();

    return {
      tireLatheGeom: tireLathe,
      treadLugGeom: lug,
      gearboxGeom: gb,
      motorCanGeom: can,
      spokeGeom: sp,
    };
  }, [quality.bevelSegments, quality.tireRadialSegments]);

  useEffect(() => {
    return () => {
      tireLatheGeom.dispose();
      treadLugGeom.dispose();
      gearboxGeom.dispose();
      motorCanGeom.dispose();
      spokeGeom.dispose();
    };
  }, [tireLatheGeom, treadLugGeom, gearboxGeom, motorCanGeom, spokeGeom]);

  // Populate instanced staggered chevron rubber tread blocks cleanly once per lug count change
  const totalTreadInstances = quality.treadLugCount * 2;
  useLayoutEffect(() => {
    const mesh = treadInstancedRef.current;
    if (!mesh) return;

    const matrix = new Matrix4();
    const quat = new Quaternion();
    const pos = new Vector3();
    const scale = new Vector3(1, 1, 1);

    let index = 0;
    for (let i = 0; i < quality.treadLugCount; i += 1) {
      const theta = (i * Math.PI * 2) / quality.treadLugCount;
      const radialY = Math.cos(theta) * 0.21;
      const radialZ = Math.sin(theta) * 0.21;

      // Pair 1 (left row staggered slightly) & Pair 2 (right row half-pitch offset)
      const pairs: Array<{ xOff: number; angleOff: number; tilt: number }> = [
        { xOff: -0.032, angleOff: 0, tilt: 0.24 },
        { xOff: 0.032, angleOff: Math.PI / quality.treadLugCount, tilt: -0.24 },
      ];

      for (const pair of pairs) {
        const phi = theta + pair.angleOff;
        pos.set(pair.xOff, Math.cos(phi) * 0.21, Math.sin(phi) * 0.21);

        // Align lug normal along radial (0, cos, sin) with chevron twist
        const normal = new Vector3(0, Math.cos(phi), Math.sin(phi)).normalize();
        quat.setFromUnitVectors(new Vector3(0, 0, 1), normal);
        const tiltQuat = new Quaternion().setFromAxisAngle(normal, pair.tilt);
        quat.premultiply(tiltQuat);

        matrix.compose(pos, quat, scale);
        mesh.setMatrixAt(index, matrix);
        index += 1;
      }

      // Silence unused variable warnings cleanly while maintaining matrix accuracy
      void radialY;
      void radialZ;
    }

    mesh.instanceMatrix.needsUpdate = true;
  }, [quality.treadLugCount]);

  return (
    <group position={position}>
      {/* Brushed Steel / Anodized T-Bracket clamping TT gearbox flush to lower deck */}
      <group position={[sign * -0.055, 0.012, 0]}>
        {/* Outer & inner vertical clamp walls */}
        {[0.082, -0.082].map((zWall, idx) => (
          <mesh key={idx} castShadow receiveShadow position={[0, 0.008, zWall]}>
            <boxGeometry args={[0.075, 0.148, 0.015]} />
            <meshStandardMaterial
              color="#3C434B"
              roughness={0.36}
              metalness={0.82}
              bumpMap={brushedMetalTex}
              bumpScale={0.0012}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>
        ))}

        {/* Upper mounting flange sitting flush beneath lower deck bottom */}
        <mesh castShadow position={[0, 0.074, 0]}>
          <boxGeometry args={[0.086, 0.014, 0.184]} />
          <meshStandardMaterial
            color="#48505A"
            roughness={0.34}
            metalness={0.84}
            bumpMap={brushedMetalTex}
            bumpScale={0.0012}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Full M3 Through-Bolt Assemblies (Socket Screw Head + Washer on front, Threaded Shaft + Nut on rear) */}
        {[-0.032, 0.032].map((yOff, i) => (
          <group key={i} position={[0, yOff, 0]}>
            {/* Bolt shaft running through bracket + gearbox holes */}
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.006, 0.006, 0.196, 8]} />
              <meshStandardMaterial color="#B8BEC6" roughness={0.28} metalness={0.9} />
            </mesh>
            {/* Outer flat stainless washer + M3 cap screw head */}
            <mesh position={[0, 0, 0.091]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.014, 0.014, 0.003, 12]} />
              <meshStandardMaterial color="#D6DBE0" roughness={0.22} metalness={0.94} />
            </mesh>
            <mesh position={[0, 0, 0.096]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.01, 0.01, 0.008, 8]} />
              <meshStandardMaterial color="#CFD4DA" roughness={0.2} metalness={0.94} />
            </mesh>
            {/* Inner flat washer + M3 Hex Nut */}
            <mesh position={[0, 0, -0.091]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.014, 0.014, 0.003, 12]} />
              <meshStandardMaterial color="#D6DBE0" roughness={0.22} metalness={0.94} />
            </mesh>
            <mesh position={[0, 0, -0.096]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 0.008, 6]} />
              <meshStandardMaterial color="#B8BEC6" roughness={0.26} metalness={0.92} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Yellow TT Geared DC Motor Housing (inward from chassis edge) */}
      <group position={[sign * -0.095, 0, 0]}>
        {/* Beveled molded yellow polycarbonate gearbox body */}
        <mesh castShadow receiveShadow geometry={gearboxGeom}>
          <meshPhysicalMaterial
            color="#E2A914"
            roughness={0.34}
            metalness={0.04}
            clearcoat={0.22}
            clearcoatRoughness={0.38}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Output stage cylindrical boss */}
        <mesh castShadow position={[sign * 0.072, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.068, 0.068, 0.072, 22]} />
          <meshPhysicalMaterial
            color="#E2A914"
            roughness={0.34}
            metalness={0.04}
            clearcoat={0.22}
            clearcoatRoughness={0.38}
          />
        </mesh>

        {/* Gearbox halves seam retainer collar */}
        <mesh position={[sign * -0.032, 0, 0]}>
          <boxGeometry args={[0.016, 0.132, 0.156]} />
          <meshStandardMaterial color="#C8930E" roughness={0.44} metalness={0.06} />
        </mesh>

        {/* Brushed steel racetrack-profile 130-series DC motor can */}
        <mesh
          castShadow
          receiveShadow
          geometry={motorCanGeom}
          position={[sign * -0.175, 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
        >
          <meshStandardMaterial
            color="#CFD4DA"
            roughness={0.24}
            metalness={0.92}
            bumpMap={brushedMetalTex}
            bumpScale={0.0014}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Motor magnetic flux crimp ring */}
        <mesh position={[sign * -0.17, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.051, 0.051, 0.068, 20]} />
          <meshStandardMaterial
            color="#B8BEC6"
            roughness={0.28}
            metalness={0.9}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Dark nylon motor endbell cap */}
        <mesh position={[sign * -0.253, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.047, 0.047, 0.024, 18]} />
          <meshStandardMaterial color="#1F2429" roughness={0.62} metalness={0.08} />
        </mesh>

        {/* Copper/Brass Fork Motor Solder Tabs */}
        {[-0.022, 0.022].map((zTab, i) => (
          <mesh key={i} position={[sign * -0.266, 0.018, zTab]}>
            <boxGeometry args={[0.018, 0.022, 0.008]} />
            <meshStandardMaterial color="#C87E32" roughness={0.26} metalness={0.9} />
          </mesh>
        ))}

        {/* Recessed subtle motor drive state indicator on outer gearbox edge */}
        <mesh position={[sign * 0.035, 0, 0.079]}>
          <boxGeometry args={[0.065, 0.013, 0.005]} />
          <meshStandardMaterial
            color={indicatorColor}
            emissive={indicatorColor}
            emissiveIntensity={indicatorEmissive}
            roughness={0.35}
          />
        </mesh>

        {/* Dual white molded nylon double-flat output shaft (outer axle + short inner tail nub) */}
        <mesh position={[sign * 0.185, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, 0.16, 14]} />
          <meshStandardMaterial color="#ECE9E0" roughness={0.44} metalness={0.04} />
        </mesh>
        <mesh position={[sign * -0.005, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.018, 0.018, 0.05, 12]} />
          <meshStandardMaterial color="#ECE9E0" roughness={0.44} metalness={0.04} />
        </mesh>
      </group>

      {/* Rotating Wheel Assembly (outer radius with treads = 0.220 touching ground at y = 0) */}
      <group ref={wheelRef} position={[sign * 0.14, 0, 0]}>
        {/* Lathe-profiled matte EPDM black rubber tire carcass */}
        <mesh
          castShadow
          receiveShadow
          geometry={tireLatheGeom}
          rotation={[0, 0, Math.PI / 2]}
        >
          <meshStandardMaterial
            color="#1A1D22"
            roughness={0.92}
            metalness={0.04}
            bumpMap={rubberGrainTex}
            bumpScale={0.0032}
          />
        </mesh>

        {/* Single InstancedMesh for all deep beveled chevron rubber tread lugs */}
        <instancedMesh
          ref={treadInstancedRef}
          castShadow
          receiveShadow
          args={[treadLugGeom, undefined, totalTreadInstances]}
        >
          <meshStandardMaterial
            color="#15181C"
            roughness={0.94}
            metalness={0.03}
            bumpMap={rubberGrainTex}
            bumpScale={0.0038}
          />
        </instancedMesh>

        {/* Dark wheel barrel */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.145, 0.145, 0.142, quality.tireRadialSegments]} />
          <meshStandardMaterial color="#252A30" roughness={0.55} metalness={0.2} />
        </mesh>

        {/* Molded Yellow ABS TT Wheel Flange */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.132, 0.132, 0.148, quality.tireRadialSegments]} />
          <meshPhysicalMaterial
            color="#E2A914"
            roughness={0.34}
            metalness={0.06}
            clearcoat={0.25}
            clearcoatRoughness={0.34}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Recessed dark spoke backing */}
        <mesh position={[sign * 0.068, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.112, 0.112, 0.016, quality.tireRadialSegments]} />
          <meshStandardMaterial color="#22272D" roughness={0.58} metalness={0.18} />
        </mesh>

        {/* Outer circular yellow ABS wheel rim ring */}
        <mesh position={[sign * 0.072, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.121, 0.011, 10, quality.tireRadialSegments]} />
          <meshPhysicalMaterial
            color="#E2A914"
            roughness={0.32}
            metalness={0.06}
            clearcoat={0.25}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* 6 Sculpted tapered ABS spokes */}
        {SPOKE_INDICES.map((idx) => {
          const angle = (idx * Math.PI * 2) / 6;
          return (
            <group key={idx} rotation={[angle, 0, 0]}>
              <mesh
                geometry={spokeGeom}
                position={[sign * 0.072, 0.068, 0]}
                rotation={[0, Math.PI / 2, 0]}
              >
                <meshPhysicalMaterial
                  color="#E2A914"
                  roughness={0.32}
                  metalness={0.06}
                  clearcoat={0.25}
                  envMapIntensity={quality.envMapIntensity}
                />
              </mesh>
            </group>
          );
        })}

        {/* Molded Central Axle Hub + Flat Stainless Washer + M2.5 Retaining Cap Screw */}
        <mesh position={[sign * 0.074, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.036, 0.042, 0.018, 18]} />
          <meshPhysicalMaterial color="#E2A914" roughness={0.32} clearcoat={0.24} />
        </mesh>
        <mesh position={[sign * 0.084, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, 0.003, 16]} />
          <meshStandardMaterial color="#D6DBE0" roughness={0.22} metalness={0.94} />
        </mesh>
        <mesh position={[sign * 0.088, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.014, 0.014, 0.008, 6]} />
          <meshStandardMaterial
            color="#CFD4DA"
            roughness={0.18}
            metalness={0.96}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>
      </group>
    </group>
  );
}
