import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import {
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  Path,
  Quaternion,
  Shape,
  TubeGeometry,
  Vector3,
  type Group,
  type InstancedMesh,
} from 'three';
import type { MotorDirection, WheelDriveState } from '../types/controller';
import type { QualityProfile } from './renderQuality';
import {
  createBrushedMetalTexture,
  createEsp32S3PcbTexture,
  createL298NPcbTexture,
  createRubberGrainTexture,
} from './roverTextures';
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
  quality: QualityProfile;
}

const GPIO_WIRE_SPECS: Array<{ offsetX: number; color: string }> = [
  { offsetX: -0.06, color: '#3B76A8' }, // GPIO 4 -> IN1
  { offsetX: -0.036, color: '#32805B' }, // GPIO 5 -> IN2
  { offsetX: -0.012, color: '#D4A11E' }, // GPIO 6 -> IN3
  { offsetX: 0.012, color: '#D97736' }, // GPIO 7 -> IN4
  { offsetX: 0.036, color: '#8A5A9E' }, // GPIO 8 -> ENA
  { offsetX: 0.06, color: '#B55B6E' }, // GPIO 9 -> ENB
];

const STANDOFF_POSITIONS: Array<[number, number]> = [
  [-0.33, -0.45],
  [0.33, -0.45],
  [-0.33, 0.45],
  [0.33, 0.45],
];

// Coordinates [x, y_top, z] of all M3 / M2.5 socket-head bolts + washers rendered cleanly in InstancedMesh
const DECK_FASTENER_POSITIONS: Array<[number, number, number]> = [
  // Lower deck top bolts holding 4 motor T-brackets (8 bolts at y = 0.347)
  [-0.375, 0.347, -0.575],
  [-0.375, 0.347, -0.505],
  [0.375, 0.347, -0.575],
  [0.375, 0.347, -0.505],
  [-0.375, 0.347, 0.505],
  [-0.375, 0.347, 0.575],
  [0.375, 0.347, 0.505],
  [0.375, 0.347, 0.575],
  // Upper deck corner screws over 4 main brass standoffs (y = 0.547)
  [-0.33, 0.547, -0.45],
  [0.33, 0.547, -0.45],
  [-0.33, 0.547, 0.45],
  [0.33, 0.547, 0.45],
  // L298N 4 corner mounting screws (z = +0.20, pcb top y = 0.594)
  [-0.175, 0.594, 0.025],
  [0.175, 0.594, 0.025],
  [-0.175, 0.594, 0.375],
  [0.175, 0.594, 0.375],
  // ESP32-S3 4 corner mounting screws (z = -0.34, pcb top y = 0.591)
  [-0.108, 0.591, -0.508],
  [0.108, 0.591, -0.508],
  [-0.108, 0.591, -0.172],
  [0.108, 0.591, -0.172],
];

const DIODE_INDICES = [-3, -2, -1, 0];

function createRoundedDeckGeometry(
  width: number,
  length: number,
  thickness: number,
  cornerRadius: number,
  bevelSegments: number,
  slots: Array<{ x: number; y: number; w: number; h: number }>,
): ExtrudeGeometry {
  const hw = width / 2;
  const hl = length / 2;
  const r = cornerRadius;

  const shape = new Shape();
  shape.moveTo(-hw + r, -hl);
  shape.lineTo(hw - r, -hl);
  shape.quadraticCurveTo(hw, -hl, hw, -hl + r);
  shape.lineTo(hw, hl - r);
  shape.quadraticCurveTo(hw, hl, hw - r, hl);
  shape.lineTo(-hw + r, hl);
  shape.quadraticCurveTo(-hw, hl, -hw, hl - r);
  shape.lineTo(-hw, -hl + r);
  shape.quadraticCurveTo(-hw, -hl, -hw + r, -hl);

  for (const s of slots) {
    const hole = new Path();
    const shw = s.w / 2;
    const shl = s.h / 2;
    const sr = Math.min(shw, shl) * 0.45;
    hole.moveTo(s.x - shw + sr, s.y - shl);
    hole.lineTo(s.x + shw - sr, s.y - shl);
    hole.quadraticCurveTo(s.x + shw, s.y - shl, s.x + shw, s.y - shl + sr);
    hole.lineTo(s.x + shw, s.y + shl - sr);
    hole.quadraticCurveTo(s.x + shw, s.y + shl, s.x + shw - sr, s.y + shl);
    hole.lineTo(s.x - shw + sr, s.y + shl);
    hole.quadraticCurveTo(s.x - shw, s.y + shl, s.x - shw, s.y + shl - sr);
    hole.lineTo(s.x - shw, s.y - shl + sr);
    hole.quadraticCurveTo(s.x - shw, s.y - shl, s.x - shw + sr, s.y - shl);
    shape.holes.push(hole);
  }

  const geom = new ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments,
  });
  geom.rotateX(Math.PI / 2);
  geom.center();
  return geom;
}

/**
 * Photorealistic digital twin of the confirmed 4WD hardware configuration:
 * - Four rubber-treaded TT wheels + yellow geared motors + steel T-brackets + M3 bolts/nuts/washers
 * - Beveled dual-deck composite chassis with milled cable cutouts & brass hex standoffs
 * - Lower-deck DC battery pack with retention strap & power leads
 * - Detailed L298N HW-095 dual H-bridge driver & ESP32-S3 Mini controller
 * - Six curved GPIO 4-9 jumper wires + separate left/right motor & battery power leads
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
  quality,
}: RobotCarModelProps) {
  const screwInstancedRef = useRef<InstancedMesh | null>(null);
  const washerInstancedRef = useRef<InstancedMesh | null>(null);

  const statusLedColor = emergencyStopped
    ? '#C7463D'
    : !connected
      ? '#73777B'
      : commandedDirection === 's'
        ? '#32805B'
        : '#D97736';
  const statusLedIntensity = !connected ? 0.08 : emergencyStopped ? 0.85 : 0.7;

  const tailLightColor =
    emergencyStopped || commandedDirection === 's'
      ? '#C7463D'
      : commandedDirection === 'b'
        ? '#B88732'
        : '#5D231E';
  const tailLightIntensity =
    emergencyStopped || commandedDirection === 's' || commandedDirection === 'b' ? 0.72 : 0.14;

  // Shared procedural PBR textures created cleanly once and disposed on unmount
  const textures = useMemo(() => {
    const rubberGrainTex = createRubberGrainTexture();
    const brushedMetalTex = createBrushedMetalTexture();
    const l298nPcbTex = createL298NPcbTexture();
    const esp32PcbTex = createEsp32S3PcbTexture();
    return { rubberGrainTex, brushedMetalTex, l298nPcbTex, esp32PcbTex };
  }, []);

  useEffect(() => {
    return () => {
      textures.rubberGrainTex.dispose();
      textures.brushedMetalTex.dispose();
      textures.l298nPcbTex?.dispose();
      textures.esp32PcbTex?.dispose();
    };
  }, [textures]);

  // Beveled deck geometries + fastener instancing primitives + curved wiring harnesses
  const geometries = useMemo(() => {
    // Lower plate: extruded 0.84 wide x 1.46 long x 0.028 (+0.006 bevel = 0.034) with strap & rear cable slot
    const lowerDeckGeom = createRoundedDeckGeometry(0.84, 1.46, 0.028, 0.06, quality.bevelSegments, [
      { x: 0, y: 0.43, w: 0.18, h: 0.065 },
      { x: -0.25, y: 0.22, w: 0.035, h: 0.09 },
      { x: 0.25, y: 0.22, w: 0.035, h: 0.09 },
    ]);

    // Upper plate: 0.78 wide x 1.28 long x 0.026 (+0.006 bevel = 0.032) with real milled oval wire cutouts
    const upperDeckGeom = createRoundedDeckGeometry(0.78, 1.28, 0.026, 0.055, quality.bevelSegments, [
      { x: -0.23, y: 0.04, w: 0.065, h: 0.17 },
      { x: 0.23, y: 0.04, w: 0.065, h: 0.17 },
      { x: 0, y: 0.45, w: 0.16, h: 0.065 },
    ]);

    const screwGeom = new CylinderGeometry(0.011, 0.011, 0.007, 8);
    const washerGeom = new CylinderGeometry(0.016, 0.016, 0.0028, 12);

    const makeTube = (pts: Vector3[], radius = 0.0052) => {
      const curve = new CatmullRomCurve3(pts);
      return new TubeGeometry(
        curve,
        quality.wireTubularSegments,
        radius,
        quality.wireRadialSegments,
        false,
      );
    };

    // Six GPIO jumper wires (GPIO 4, 5, 6, 7, 8, 9) arching smoothly between ESP32-S3 and L298N headers
    const gpioTubes = GPIO_WIRE_SPECS.map((spec) =>
      makeTube([
        new Vector3(spec.offsetX, 0.608, -0.215),
        new Vector3(spec.offsetX * 1.12, 0.638, -0.15),
        new Vector3(spec.offsetX * 0.96, 0.638, -0.055),
        new Vector3(spec.offsetX * 0.82, 0.614, 0.02),
      ]),
    );

    // DC battery pack +V (red) & GND (black) power wires rising through rear upper-deck cutout into L298N power terminal
    const batteryPos = makeTube(
      [
        new Vector3(-0.04, 0.431, 0.315),
        new Vector3(-0.048, 0.495, 0.45),
        new Vector3(-0.048, 0.59, 0.445),
        new Vector3(-0.048, 0.618, 0.355),
      ],
      0.0068,
    );
    const batteryNeg = makeTube(
      [
        new Vector3(0.03, 0.431, 0.315),
        new Vector3(0.015, 0.495, 0.45),
        new Vector3(0.004, 0.59, 0.445),
        new Vector3(0, 0.618, 0.355),
      ],
      0.0068,
    );

    // Left motors parallel bus wires: L298N OUT1/OUT2 -> upper deck milled oval cutout (-0.23, 0.04) -> FL & RL tabs (-0.068, 0.238)
    const leftFrontWire = makeTube(
      [
        new Vector3(-0.19, 0.616, 0.165),
        new Vector3(-0.23, 0.57, 0.065),
        new Vector3(-0.23, 0.455, 0.01),
        new Vector3(-0.18, 0.375, -0.34),
        new Vector3(-0.068, 0.238, -0.54),
      ],
      0.0055,
    );
    const leftRearWire = makeTube(
      [
        new Vector3(-0.19, 0.616, 0.215),
        new Vector3(-0.235, 0.57, 0.085),
        new Vector3(-0.235, 0.455, 0.1),
        new Vector3(-0.18, 0.375, 0.38),
        new Vector3(-0.068, 0.238, 0.54),
      ],
      0.0055,
    );

    // Right motors parallel bus wires: L298N OUT3/OUT4 -> upper deck milled oval cutout (+0.23, 0.04) -> FR & RR tabs (+0.068, 0.238)
    const rightFrontWire = makeTube(
      [
        new Vector3(0.19, 0.616, 0.165),
        new Vector3(0.23, 0.57, 0.065),
        new Vector3(0.23, 0.455, 0.01),
        new Vector3(0.18, 0.375, -0.34),
        new Vector3(0.068, 0.238, -0.54),
      ],
      0.0055,
    );
    const rightRearWire = makeTube(
      [
        new Vector3(0.19, 0.616, 0.215),
        new Vector3(0.235, 0.57, 0.085),
        new Vector3(0.235, 0.455, 0.1),
        new Vector3(0.18, 0.375, 0.38),
        new Vector3(0.068, 0.238, 0.54),
      ],
      0.0055,
    );

    return {
      lowerDeckGeom,
      upperDeckGeom,
      screwGeom,
      washerGeom,
      gpioTubes,
      batteryPos,
      batteryNeg,
      leftFrontWire,
      leftRearWire,
      rightFrontWire,
      rightRearWire,
    };
  }, [quality.bevelSegments, quality.wireRadialSegments, quality.wireTubularSegments]);

  useEffect(() => {
    return () => {
      geometries.lowerDeckGeom.dispose();
      geometries.upperDeckGeom.dispose();
      geometries.screwGeom.dispose();
      geometries.washerGeom.dispose();
      geometries.gpioTubes.forEach((g) => g.dispose());
      geometries.batteryPos.dispose();
      geometries.batteryNeg.dispose();
      geometries.leftFrontWire.dispose();
      geometries.leftRearWire.dispose();
      geometries.rightFrontWire.dispose();
      geometries.rightRearWire.dispose();
    };
  }, [geometries]);

  // Populate instanced deck fasteners (bolts & washers) once
  useLayoutEffect(() => {
    const screwMesh = screwInstancedRef.current;
    const washerMesh = washerInstancedRef.current;
    if (!screwMesh || !washerMesh) return;

    const matrix = new Matrix4();
    const quat = new Quaternion();
    const scale = new Vector3(1, 1, 1);

    DECK_FASTENER_POSITIONS.forEach(([x, yTop, z], idx) => {
      matrix.compose(new Vector3(x, yTop + 0.0014, z), quat, scale);
      washerMesh.setMatrixAt(idx, matrix);

      matrix.compose(new Vector3(x, yTop + 0.006, z), quat, scale);
      screwMesh.setMatrixAt(idx, matrix);
    });

    washerMesh.instanceMatrix.needsUpdate = true;
    screwMesh.instanceMatrix.needsUpdate = true;
  }, [geometries]);

  return (
    <group>
      {/* Four Separate High-Fidelity Rubber-Tyred Wheel + TT Motor Assemblies */}
      <WheelAssembly
        position={[-0.43, 0.22, -0.54]}
        side="left"
        wheelRef={flWheelRef}
        driveState={leftDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
      />
      <WheelAssembly
        position={[0.43, 0.22, -0.54]}
        side="right"
        wheelRef={frWheelRef}
        driveState={rightDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
      />
      <WheelAssembly
        position={[-0.43, 0.22, 0.54]}
        side="left"
        wheelRef={rlWheelRef}
        driveState={leftDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
      />
      <WheelAssembly
        position={[0.43, 0.22, 0.54]}
        side="right"
        wheelRef={rrWheelRef}
        driveState={rightDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
      />

      {/* Sprung Dual-Deck Chassis & Electronics */}
      <group ref={chassisBodyRef}>
        {/* Lower Beveled Composite Chassis Deck (spans y = 0.313 flush on T-brackets -> y = 0.347) */}
        <mesh castShadow receiveShadow geometry={geometries.lowerDeckGeom} position={[0, 0.33, 0]}>
          <meshPhysicalMaterial
            color="#22272E"
            roughness={0.44}
            metalness={0.26}
            clearcoat={0.14}
            clearcoatRoughness={0.48}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Brushed Aluminum Side Trim Strips along Lower Deck Edges */}
        {[-0.422, 0.422].map((xPos, idx) => (
          <mesh key={idx} position={[xPos, 0.33, 0]}>
            <boxGeometry args={[0.01, 0.022, 1.32]} />
            <meshStandardMaterial
              color="#9AA0A6"
              roughness={0.28}
              metalness={0.88}
              bumpMap={textures.brushedMetalTex}
              bumpScale={0.001}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>
        ))}

        {/* Front Chassis Nose Trim & Headlamps (-Z) */}
        <group position={[0, 0.33, -0.742]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.044, 0.038]} />
            <meshStandardMaterial color="#1C2025" roughness={0.5} metalness={0.36} />
          </mesh>
          {[-0.22, 0.22].map((xPos, idx) => (
            <group key={idx} position={[xPos, 0.002, -0.02]}>
              <mesh>
                <boxGeometry args={[0.115, 0.026, 0.008]} />
                <meshStandardMaterial color="#363C42" roughness={0.38} metalness={0.75} />
              </mesh>
              <mesh position={[0, 0, -0.003]}>
                <boxGeometry args={[0.095, 0.018, 0.004]} />
                <meshStandardMaterial
                  color="#F5F2E8"
                  emissive="#FFF7E2"
                  emissiveIntensity={connected ? 0.55 : 0.08}
                  roughness={0.2}
                />
              </mesh>
            </group>
          ))}
        </group>

        {/* Rear Chassis Trim & Brake/Reverse Indicator Bar (+Z) */}
        <group position={[0, 0.33, 0.742]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.044, 0.038]} />
            <meshStandardMaterial color="#1C2025" roughness={0.5} metalness={0.36} />
          </mesh>
          <mesh position={[0, 0.002, 0.02]}>
            <boxGeometry args={[0.46, 0.02, 0.008]} />
            <meshStandardMaterial
              color={tailLightColor}
              emissive={tailLightColor}
              emissiveIntensity={tailLightIntensity}
              roughness={0.3}
            />
          </mesh>
        </group>

        {/* Four Knurled Brass M3 Hex Standoffs + Bottom Hex Nuts/Washers between Lower (0.347) & Upper (0.515) */}
        {STANDOFF_POSITIONS.map(([x, z], idx) => (
          <group key={idx}>
            <mesh castShadow position={[x, 0.431, z]}>
              <cylinderGeometry args={[0.019, 0.019, 0.168, 6]} />
              <meshStandardMaterial
                color="#C6922C"
                roughness={0.24}
                metalness={0.92}
                envMapIntensity={quality.envMapIntensity}
              />
            </mesh>
            {/* Bottom brass hex nut & washer under lower deck (y = 0.313) */}
            <mesh position={[x, 0.311, z]}>
              <cylinderGeometry args={[0.016, 0.016, 0.003, 10]} />
              <meshStandardMaterial color="#D6DBE0" roughness={0.22} metalness={0.92} />
            </mesh>
            <mesh position={[x, 0.306, z]}>
              <cylinderGeometry args={[0.013, 0.013, 0.008, 6]} />
              <meshStandardMaterial color="#B8BEC6" roughness={0.24} metalness={0.92} />
            </mesh>
          </group>
        ))}

        {/* Instanced Stainless Flat Washers & Socket-Head Bolts across Decks & PCBs */}
        <instancedMesh
          ref={washerInstancedRef}
          args={[geometries.washerGeom, undefined, DECK_FASTENER_POSITIONS.length]}
        >
          <meshStandardMaterial
            color="#CFD4DA"
            roughness={0.22}
            metalness={0.94}
            envMapIntensity={quality.envMapIntensity}
          />
        </instancedMesh>
        <instancedMesh
          ref={screwInstancedRef}
          castShadow
          args={[geometries.screwGeom, undefined, DECK_FASTENER_POSITIONS.length]}
        >
          <meshStandardMaterial
            color="#DCE0E5"
            roughness={0.18}
            metalness={0.96}
            envMapIntensity={quality.envMapIntensity}
          />
        </instancedMesh>

        {/* Enclosed DC Power Battery Holder & Strap on Lower Deck Top (y = 0.347) */}
        <group position={[0, 0.392, 0.18]}>
          {/* Anti-slip closed-cell foam pad */}
          <mesh position={[0, -0.041, 0]}>
            <boxGeometry args={[0.38, 0.008, 0.34]} />
            <meshStandardMaterial color="#14171A" roughness={0.92} />
          </mesh>
          {/* Matte enclosed battery pack housing */}
          <mesh castShadow receiveShadow position={[0, 0, 0]}>
            <boxGeometry args={[0.35, 0.074, 0.32]} />
            <meshStandardMaterial color="#23384F" roughness={0.48} metalness={0.12} />
          </mesh>
          {/* Top molded lead strain-relief cap */}
          <mesh position={[-0.005, 0.039, 0.13]}>
            <boxGeometry args={[0.11, 0.012, 0.045]} />
            <meshStandardMaterial color="#191D21" roughness={0.68} />
          </mesh>
          {/* Woven black retention strap looping tightly around pack */}
          <mesh position={[0, 0.003, -0.02]}>
            <boxGeometry args={[0.37, 0.082, 0.085]} />
            <meshStandardMaterial color="#171A1E" roughness={0.88} />
          </mesh>
        </group>

        {/* Upper Beveled Composite Electronics Deck (spans y = 0.515..0.547) */}
        <mesh castShadow receiveShadow geometry={geometries.upperDeckGeom} position={[0, 0.531, 0]}>
          <meshPhysicalMaterial
            color="#1C2127"
            roughness={0.42}
            metalness={0.28}
            clearcoat={0.14}
            clearcoatRoughness={0.48}
            envMapIntensity={quality.envMapIntensity}
          />
        </mesh>

        {/* Rubber Edge Grommet Trim around Oval Wire Cutouts */}
        {[-0.23, 0.23].map((xSlot, idx) => (
          <mesh key={idx} position={[xSlot, 0.547, 0.04]}>
            <boxGeometry args={[0.076, 0.004, 0.18]} />
            <meshStandardMaterial color="#14171A" roughness={0.85} />
          </mesh>
        ))}

        {/* L298N HW-095 Dual Motor Driver Module (mounted on 4 brass M2.5 standoffs; PCB y = 0.584) */}
        <group position={[0, 0.584, 0.2]}>
          {[
            [-0.175, -0.175],
            [0.175, -0.175],
            [-0.175, 0.175],
            [0.175, 0.175],
          ].map(([sx, sz], idx) => (
            <mesh key={idx} position={[sx, -0.019, sz]}>
              <cylinderGeometry args={[0.011, 0.011, 0.036, 6]} />
              <meshStandardMaterial color="#C6922C" roughness={0.26} metalness={0.9} />
            </mesh>
          ))}

          {/* Red solder-mask L298N HW-095 PCB with crisp silkscreen texture */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.4, 0.02, 0.4]} />
            <meshPhysicalMaterial
              color={textures.l298nPcbTex ? '#FFFFFF' : '#A4261E'}
              map={textures.l298nPcbTex}
              roughness={0.48}
              metalness={0.1}
              clearcoat={0.18}
              clearcoatRoughness={0.4}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

          {/* Black Anodized Extruded Aluminum 7-Fin Heatsink + L298N Multiwatt-15 IC + 15 Pins */}
          <mesh castShadow position={[0, 0.021, 0.035]}>
            <boxGeometry args={[0.215, 0.022, 0.14]} />
            <meshStandardMaterial
              color="#1F242A"
              roughness={0.3}
              metalness={0.88}
              bumpMap={textures.brushedMetalTex}
              bumpScale={0.001}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>
          {[-0.084, -0.056, -0.028, 0, 0.028, 0.056, 0.084].map((xFin, idx) => (
            <mesh key={idx} castShadow position={[xFin, 0.074, 0.035]}>
              <boxGeometry args={[0.013, 0.11, 0.136]} />
              <meshStandardMaterial
                color="#252B31"
                roughness={0.28}
                metalness={0.88}
                envMapIntensity={quality.envMapIntensity}
              />
            </mesh>
          ))}
          {/* Multiwatt-15 L298N epoxy IC package clamped to heatsink */}
          <mesh castShadow position={[0, 0.05, -0.044]}>
            <boxGeometry args={[0.135, 0.068, 0.02]} />
            <meshStandardMaterial color="#15181C" roughness={0.44} metalness={0.08} />
          </mesh>
          {/* Clamping M3 Bolt + Washer holding L298N tab */}
          <mesh position={[0, 0.068, -0.056]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 0.003, 12]} />
            <meshStandardMaterial color="#D6DBE0" roughness={0.22} metalness={0.94} />
          </mesh>
          <mesh position={[0, 0.068, -0.061]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.011, 0.011, 0.008, 8]} />
            <meshStandardMaterial color="#CFD4DA" roughness={0.18} metalness={0.95} />
          </mesh>
          {/* Staggered metallic L298N IC pins descending cleanly into PCB pads */}
          {quality.enableFinePassives &&
            [-3, -2, -1, 0, 1, 2, 3].map((pIdx) => (
              <mesh key={pIdx} position={[pIdx * 0.016, 0.015, -0.054]}>
                <boxGeometry args={[0.005, 0.014, 0.005]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
              </mesh>
            ))}

          {/* Left & Right 2-Pin Blue Screw Terminals (OUT1/OUT2 & OUT3/OUT4) */}
          {[-0.165, 0.165].map((xPos, idx) => (
            <group key={idx} position={[xPos, 0.034, -0.01]}>
              <mesh castShadow>
                <boxGeometry args={[0.065, 0.048, 0.14]} />
                <meshStandardMaterial color="#1F5F96" roughness={0.42} metalness={0.06} />
              </mesh>
              {[-0.034, 0.034].map((zScr, sIdx) => (
                <group key={sIdx} position={[0, 0.025, zScr]}>
                  <mesh>
                    <cylinderGeometry args={[0.015, 0.015, 0.005, 12]} />
                    <meshStandardMaterial color="#D6DBE0" roughness={0.2} metalness={0.94} />
                  </mesh>
                  {/* Dark wire entry opening */}
                  <mesh position={[xPos < 0 ? -0.033 : 0.033, -0.012, 0]}>
                    <boxGeometry args={[0.004, 0.02, 0.028]} />
                    <meshStandardMaterial color="#14171A" roughness={0.85} />
                  </mesh>
                </group>
              ))}
            </group>
          ))}

          {/* Rear 3-Pin Blue Power Screw Terminal (+12V / GND / +5V) */}
          <group position={[0, 0.034, 0.155]}>
            <mesh castShadow>
              <boxGeometry args={[0.17, 0.048, 0.065]} />
              <meshStandardMaterial color="#1F5F96" roughness={0.42} metalness={0.06} />
            </mesh>
            {[-0.048, 0, 0.048].map((xScr, sIdx) => (
              <mesh key={sIdx} position={[xScr, 0.025, 0]}>
                <cylinderGeometry args={[0.014, 0.014, 0.005, 12]} />
                <meshStandardMaterial color="#D6DBE0" roughness={0.2} metalness={0.94} />
              </mesh>
            ))}
          </group>

          {/* Dual Radial Electrolytic Filtering Capacitors */}
          {[-0.082, 0.082].map((xCap, idx) => (
            <group key={idx} position={[xCap, 0.038, -0.112]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.022, 0.022, 0.056, 16]} />
                <meshStandardMaterial color="#1D2228" roughness={0.4} metalness={0.2} />
              </mesh>
              <mesh position={[0, 0.029, 0]}>
                <cylinderGeometry args={[0.02, 0.02, 0.003, 16]} />
                <meshStandardMaterial
                  color="#D2D7DC"
                  roughness={0.22}
                  metalness={0.94}
                  envMapIntensity={quality.envMapIntensity}
                />
              </mesh>
            </group>
          ))}

          {/* 8 Flyback Protection Diodes (2 banks of 4 black epoxy bodies + silver cathode rings) */}
          {quality.enableFinePassives &&
            [-0.125, 0.05].map((xStart, bankIdx) =>
              DIODE_INDICES.map((dIdx) => (
                <group
                  key={`${bankIdx}-${dIdx}`}
                  position={[xStart + (dIdx + 3) * 0.022, 0.017, -0.13]}
                >
                  <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.006, 0.006, 0.028, 8]} />
                    <meshStandardMaterial color="#191C20" roughness={0.5} />
                  </mesh>
                  <mesh position={[0, 0, 0.009]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.0062, 0.0062, 0.005, 8]} />
                    <meshStandardMaterial color="#D6DBE0" roughness={0.25} metalness={0.85} />
                  </mesh>
                </group>
              )),
            )}

          {/* 78M05 5V Regulator + 5V Enable Jumper Header */}
          <mesh position={[-0.025, 0.017, 0.11]}>
            <boxGeometry args={[0.028, 0.012, 0.026]} />
            <meshStandardMaterial color="#191C20" roughness={0.45} />
          </mesh>
          <mesh position={[0.035, 0.02, 0.11]}>
            <boxGeometry args={[0.018, 0.022, 0.014]} />
            <meshStandardMaterial color="#1C2025" roughness={0.62} />
          </mesh>

          {/* 6-Pin Logic Header Housing + Black Dupont Plugs (ENA, IN1, IN2, IN3, IN4, ENB) */}
          <mesh position={[0, 0.022, -0.18]}>
            <boxGeometry args={[0.148, 0.026, 0.028]} />
            <meshStandardMaterial color="#191C20" roughness={0.6} />
          </mesh>

          {/* Red L298N Power Indicator LED */}
          <mesh position={[-0.13, 0.014, -0.145]}>
            <sphereGeometry args={[0.011, 10, 10]} />
            <meshStandardMaterial color="#C7463D" emissive="#C7463D" emissiveIntensity={0.75} />
          </mesh>
        </group>

        {/* ESP32-S3 Mini Controller Module mounted cleanly forward of L298N (PCB y = 0.582) */}
        <group position={[0, 0.582, -0.34]}>
          {[
            [-0.108, -0.168],
            [0.108, -0.168],
            [-0.108, 0.168],
            [0.108, 0.168],
          ].map(([sx, sz], idx) => (
            <mesh key={idx} position={[sx, -0.019, sz]}>
              <cylinderGeometry args={[0.01, 0.01, 0.034, 6]} />
              <meshStandardMaterial color="#C6922C" roughness={0.26} metalness={0.9} />
            </mesh>
          ))}

          {/* Dark Matte ESP32-S3 PCB with Silkscreen & Antenna Trace Texture */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.25, 0.018, 0.38]} />
            <meshPhysicalMaterial
              color={textures.esp32PcbTex ? '#FFFFFF' : '#1B2027'}
              map={textures.esp32PcbTex}
              roughness={0.5}
              metalness={0.14}
              clearcoat={0.14}
              clearcoatRoughness={0.48}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

          {/* Twin Molded Header Strips + Gold 2.54mm GPIO Pins */}
          {[-0.1, 0.1].map((xPin, idx) => (
            <group key={idx} position={[xPin, 0.014, 0]}>
              <mesh>
                <boxGeometry args={[0.022, 0.01, 0.31]} />
                <meshStandardMaterial color="#15181C" roughness={0.68} />
              </mesh>
              <mesh position={[0, 0.008, 0]}>
                <boxGeometry args={[0.01, 0.008, 0.3]} />
                <meshStandardMaterial
                  color="#C6922C"
                  roughness={0.2}
                  metalness={0.94}
                  envMapIntensity={quality.envMapIntensity}
                />
              </mesh>
            </group>
          ))}

          {/* Brushed Nickel ESP32-S3 RF Shield Can */}
          <mesh castShadow position={[0, 0.025, -0.052]}>
            <boxGeometry args={[0.156, 0.032, 0.156]} />
            <meshStandardMaterial
              color="#D2D7DC"
              roughness={0.22}
              metalness={0.94}
              bumpMap={textures.brushedMetalTex}
              bumpScale={0.001}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

          {/* Machined Stainless Steel USB-C Connector + Dark Inner Opening & Contact Tongue */}
          <mesh castShadow position={[0, 0.02, 0.165]}>
            <boxGeometry args={[0.08, 0.025, 0.056]} />
            <meshStandardMaterial
              color="#C4CAD2"
              roughness={0.22}
              metalness={0.94}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>
          <mesh position={[0, 0.02, 0.194]}>
            <boxGeometry args={[0.058, 0.013, 0.004]} />
            <meshStandardMaterial color="#14171A" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.02, 0.193]}>
            <boxGeometry args={[0.042, 0.004, 0.005]} />
            <meshStandardMaterial color="#252B31" roughness={0.6} />
          </mesh>

          {/* USB-UART / PMIC QFN IC + Crystal Oscillator + Twin Tactile RST / BOOT Pushbuttons */}
          <mesh position={[0, 0.013, 0.068]}>
            <boxGeometry args={[0.046, 0.008, 0.046]} />
            <meshStandardMaterial color="#14171A" roughness={0.44} />
          </mesh>
          {quality.enableFinePassives && (
            <mesh position={[-0.045, 0.012, 0.055]}>
              <boxGeometry args={[0.022, 0.006, 0.016]} />
              <meshStandardMaterial color="#D2D7DC" roughness={0.25} metalness={0.9} />
            </mesh>
          )}
          {[-0.054, 0.054].map((xBtn, idx) => (
            <group key={idx} position={[xBtn, 0.014, 0.135]}>
              <mesh>
                <boxGeometry args={[0.026, 0.01, 0.02]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.24} metalness={0.9} />
              </mesh>
              <mesh position={[0, 0.007, 0]}>
                <cylinderGeometry args={[0.0065, 0.0065, 0.006, 12]} />
                <meshStandardMaterial color="#1A1D22" roughness={0.58} />
              </mesh>
            </group>
          ))}

          {/* Telemetry Status Indicator LED */}
          <mesh position={[0.068, 0.014, 0.088]}>
            <sphereGeometry args={[0.012, 12, 12]} />
            <meshStandardMaterial
              color={statusLedColor}
              emissive={statusLedColor}
              emissiveIntensity={statusLedIntensity}
            />
          </mesh>

          {/* Molded 6-Pin Dupont Connector Plug Block (GPIO 4, 5, 6, 7, 8, 9) */}
          <mesh position={[0, 0.022, 0.125]}>
            <boxGeometry args={[0.146, 0.024, 0.028]} />
            <meshStandardMaterial color="#191C20" roughness={0.6} />
          </mesh>
        </group>

        {/* Neat Physically Routed Wiring Harnesses */}
        <group>
          {/* Six Color-Coded GPIO Wires (GPIO 4, 5, 6, 7, 8, 9) */}
          {GPIO_WIRE_SPECS.map((spec, idx) => (
            <mesh key={idx} castShadow geometry={geometries.gpioTubes[idx]}>
              <meshStandardMaterial color={spec.color} roughness={0.46} metalness={0.04} />
            </mesh>
          ))}

          {/* Battery Power Pair (+V Red / GND Black -> L298N) */}
          <mesh castShadow geometry={geometries.batteryPos}>
            <meshStandardMaterial color="#C7463D" roughness={0.48} />
          </mesh>
          <mesh castShadow geometry={geometries.batteryNeg}>
            <meshStandardMaterial color="#1C2025" roughness={0.52} />
          </mesh>

          {/* Separate Left & Right Motor Power Pairs */}
          <mesh castShadow geometry={geometries.leftFrontWire}>
            <meshStandardMaterial color="#D97736" roughness={0.5} />
          </mesh>
          <mesh castShadow geometry={geometries.leftRearWire}>
            <meshStandardMaterial color="#252A30" roughness={0.52} />
          </mesh>
          <mesh castShadow geometry={geometries.rightFrontWire}>
            <meshStandardMaterial color="#D97736" roughness={0.5} />
          </mesh>
          <mesh castShadow geometry={geometries.rightRearWire}>
            <meshStandardMaterial color="#252A30" roughness={0.52} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
