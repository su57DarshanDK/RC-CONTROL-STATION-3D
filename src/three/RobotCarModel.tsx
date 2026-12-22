import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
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
import type { InspectableComponentId } from './componentSpecs';
import type { QualityProfile } from './renderQuality';
import {
  createBrushedMetalTexture,
  createChassisCompositeTexture,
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
  selectedComponent: InspectableComponentId | null;
  onSelectComponent: (id: InspectableComponentId) => void;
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

// Coordinates [x, y_top, z] of M3 / M2.5 stainless socket bolts + washers rendered via InstancedMesh
const DECK_FASTENER_POSITIONS: Array<[number, number, number]> = [
  // Lower deck top bolts holding 4 motor T-brackets (y = 0.347)
  [-0.375, 0.347, -0.575],
  [-0.375, 0.347, -0.505],
  [0.375, 0.347, -0.575],
  [0.375, 0.347, -0.505],
  [-0.375, 0.347, 0.505],
  [-0.375, 0.347, 0.575],
  [0.375, 0.347, 0.505],
  [0.375, 0.347, 0.575],
  // Upper deck corner screws over 4 brass M3 standoffs (y = 0.547)
  [-0.33, 0.547, -0.45],
  [0.33, 0.547, -0.45],
  [-0.33, 0.547, 0.45],
  [0.33, 0.547, 0.45],
  // L298N 4 corner mounting screws (y = 0.594)
  [-0.175, 0.594, 0.025],
  [0.175, 0.594, 0.025],
  [-0.175, 0.594, 0.375],
  [0.175, 0.594, 0.375],
  // ESP32-S3 4 corner mounting screws (y = 0.591)
  [-0.108, 0.591, -0.508],
  [0.108, 0.591, -0.508],
  [-0.108, 0.591, -0.172],
  [0.108, 0.591, -0.172],
];

const DIODE_INDICES = [-3, -2, -1, 0];

function createTaperedChassisGeometry(
  width: number,
  length: number,
  noseWidth: number,
  chamferDepth: number,
  thickness: number,
  bevelSegments: number,
  slots: Array<{ x: number; y: number; w: number; h: number }>,
): ExtrudeGeometry {
  const hw = width / 2;
  const hl = length / 2;
  const nw = noseWidth / 2;
  const cd = chamferDepth;

  const shape = new Shape();
  shape.moveTo(-nw, -hl);
  shape.lineTo(nw, -hl);
  shape.lineTo(hw, -hl + cd);
  shape.lineTo(hw, hl - cd);
  shape.lineTo(nw, hl);
  shape.lineTo(-nw, hl);
  shape.lineTo(-hw, hl - cd);
  shape.lineTo(-hw, -hl + cd);
  shape.closePath();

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
 * - Laser-cut chamfered composite Lower & Upper chassis decks with milled cable slots & brass standoffs
 * - Contoured 7.4V 2S battery pack with holder, woven retention strap, JST lead, and power bus
 * - Detailed L298N HW-095 dual H-bridge driver & ESP32-S3 Mini controller
 * - Six curved GPIO 4-9 jumper wires + separate left/right motor & 7.4V power leads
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
  selectedComponent,
  onSelectComponent,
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
    const chassisCompositeTex = createChassisCompositeTexture();
    const l298nPcbTex = createL298NPcbTexture();
    const esp32PcbTex = createEsp32S3PcbTexture();
    return {
      rubberGrainTex,
      brushedMetalTex,
      chassisCompositeTex,
      l298nPcbTex,
      esp32PcbTex,
    };
  }, []);

  useEffect(() => {
    return () => {
      textures.rubberGrainTex.dispose();
      textures.brushedMetalTex.dispose();
      textures.chassisCompositeTex.dispose();
      textures.l298nPcbTex?.dispose();
      textures.esp32PcbTex?.dispose();
    };
  }, [textures]);

  const geometries = useMemo(() => {
    const lowerDeckGeom = createTaperedChassisGeometry(
      0.84,
      1.46,
      0.62,
      0.12,
      0.028,
      quality.bevelSegments,
      [
        { x: 0, y: 0.43, w: 0.18, h: 0.065 },
        { x: -0.25, y: 0.22, w: 0.035, h: 0.09 },
        { x: 0.25, y: 0.22, w: 0.035, h: 0.09 },
      ],
    );

    const upperDeckGeom = createTaperedChassisGeometry(
      0.78,
      1.28,
      0.58,
      0.11,
      0.026,
      quality.bevelSegments,
      [
        { x: -0.23, y: 0.04, w: 0.065, h: 0.17 },
        { x: 0.23, y: 0.04, w: 0.065, h: 0.17 },
        { x: 0, y: 0.45, w: 0.16, h: 0.065 },
      ],
    );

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

    const gpioTubes = GPIO_WIRE_SPECS.map((spec) =>
      makeTube([
        new Vector3(spec.offsetX, 0.608, -0.215),
        new Vector3(spec.offsetX * 1.12, 0.638, -0.15),
        new Vector3(spec.offsetX * 0.96, 0.638, -0.055),
        new Vector3(spec.offsetX * 0.82, 0.614, 0.02),
      ]),
    );

    // 7.4V Battery Pack +V (red) & GND (black) power leads rising through rear cutout into L298N
    const batteryPos = makeTube(
      [
        new Vector3(-0.04, 0.425, 0.34),
        new Vector3(-0.048, 0.495, 0.45),
        new Vector3(-0.048, 0.59, 0.445),
        new Vector3(-0.048, 0.618, 0.355),
      ],
      0.0068,
    );
    const batteryNeg = makeTube(
      [
        new Vector3(0.03, 0.425, 0.34),
        new Vector3(0.015, 0.495, 0.45),
        new Vector3(0.004, 0.59, 0.445),
        new Vector3(0, 0.618, 0.355),
      ],
      0.0068,
    );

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

  const makeClickHandler =
    (id: InspectableComponentId) => (e: ThreeEvent<MouseEvent>) => {
      if (e.delta > 5) return;
      e.stopPropagation();
      onSelectComponent(id);
    };

  const makePointerProps = (id: InspectableComponentId) => ({
    onClick: makeClickHandler(id),
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      document.body.style.cursor = 'auto';
    },
  });

  const chassisSelected = selectedComponent === 'chassis';
  const batterySelected = selectedComponent === 'battery';
  const l298nSelected = selectedComponent === 'l298n';
  const esp32Selected = selectedComponent === 'esp32';

  return (
    <group>
      {/* Four Separate Rubber-Tyred TT Wheel + Geared Motor Assemblies */}
      <WheelAssembly
        position={[-0.43, 0.22, -0.54]}
        side="left"
        wheelRef={flWheelRef}
        driveState={leftDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
        isSelected={selectedComponent === 'leftMotors'}
        onSelectComponent={onSelectComponent}
      />
      <WheelAssembly
        position={[0.43, 0.22, -0.54]}
        side="right"
        wheelRef={frWheelRef}
        driveState={rightDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
        isSelected={selectedComponent === 'rightMotors'}
        onSelectComponent={onSelectComponent}
      />
      <WheelAssembly
        position={[-0.43, 0.22, 0.54]}
        side="left"
        wheelRef={rlWheelRef}
        driveState={leftDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
        isSelected={selectedComponent === 'leftMotors'}
        onSelectComponent={onSelectComponent}
      />
      <WheelAssembly
        position={[0.43, 0.22, 0.54]}
        side="right"
        wheelRef={rrWheelRef}
        driveState={rightDriveState}
        quality={quality}
        rubberGrainTex={textures.rubberGrainTex}
        brushedMetalTex={textures.brushedMetalTex}
        isSelected={selectedComponent === 'rightMotors'}
        onSelectComponent={onSelectComponent}
      />

      {/* Sprung Dual-Deck Chassis & Electronics */}
      <group ref={chassisBodyRef}>
        {/* Clickable Structural Chassis Deck Group */}
        <group {...makePointerProps('chassis')}>
          {/* Lower Chamfered Composite Chassis Deck (y = 0.313 flush on T-brackets -> y = 0.347) */}
          <mesh castShadow receiveShadow geometry={geometries.lowerDeckGeom} position={[0, 0.33, 0]}>
            <meshPhysicalMaterial
              color={chassisSelected ? '#2F3640' : '#22272E'}
              roughness={0.44}
              metalness={0.22}
              clearcoat={0.14}
              clearcoatRoughness={0.48}
              bumpMap={textures.chassisCompositeTex}
              bumpScale={0.0009}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

          {/* Upper Chamfered Composite Electronics Deck (spans y = 0.515..0.547) */}
          <mesh castShadow receiveShadow geometry={geometries.upperDeckGeom} position={[0, 0.531, 0]}>
            <meshPhysicalMaterial
              color={chassisSelected ? '#2C333D' : '#1C2127'}
              roughness={0.42}
              metalness={0.24}
              clearcoat={0.14}
              clearcoatRoughness={0.48}
              bumpMap={textures.chassisCompositeTex}
              bumpScale={0.0009}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

          {/* Brushed Aluminum Side Trim Strips along Lower Deck */}
          {[-0.422, 0.422].map((xPos, idx) => (
            <mesh key={idx} position={[xPos, 0.33, 0]}>
              <boxGeometry args={[0.01, 0.022, 1.18]} />
              <meshStandardMaterial
                color={chassisSelected ? '#D97736' : '#9AA0A6'}
                roughness={0.28}
                metalness={chassisSelected ? 0.45 : 0.88}
                bumpMap={textures.brushedMetalTex}
                bumpScale={0.001}
                envMapIntensity={quality.envMapIntensity}
              />
            </mesh>
          ))}

          {/* Front Chassis Nose Trim & Headlamps (-Z) */}
          <group position={[0, 0.33, -0.736]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.58, 0.04, 0.034]} />
              <meshStandardMaterial color="#1C2025" roughness={0.5} metalness={0.36} />
            </mesh>
            {[-0.19, 0.19].map((xPos, idx) => (
              <group key={idx} position={[xPos, 0.002, -0.018]}>
                <mesh>
                  <boxGeometry args={[0.105, 0.024, 0.008]} />
                  <meshStandardMaterial color="#363C42" roughness={0.38} metalness={0.75} />
                </mesh>
                <mesh position={[0, 0, -0.003]}>
                  <boxGeometry args={[0.088, 0.016, 0.004]} />
                  <meshStandardMaterial
                    color="#F5F2E8"
                    emissive="#FFF7E2"
                    emissiveIntensity={connected ? 0.52 : 0.08}
                    roughness={0.2}
                  />
                </mesh>
              </group>
            ))}
          </group>

          {/* Rear Chassis Trim & Brake/Reverse Indicator Bar (+Z) */}
          <group position={[0, 0.33, 0.736]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.58, 0.04, 0.034]} />
              <meshStandardMaterial color="#1C2025" roughness={0.5} metalness={0.36} />
            </mesh>
            <mesh position={[0, 0.002, 0.018]}>
              <boxGeometry args={[0.42, 0.018, 0.008]} />
              <meshStandardMaterial
                color={tailLightColor}
                emissive={tailLightColor}
                emissiveIntensity={tailLightIntensity}
                roughness={0.3}
              />
            </mesh>
          </group>

          {/* Four Knurled Brass M3 Hex Standoffs + Bottom Hex Nuts/Washers */}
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

          {/* Rubber Edge Grommet Trim around Oval Wire Cutouts */}
          {[-0.23, 0.23].map((xSlot, idx) => (
            <mesh key={idx} position={[xSlot, 0.547, 0.04]}>
              <boxGeometry args={[0.076, 0.004, 0.18]} />
              <meshStandardMaterial color="#14171A" roughness={0.85} />
            </mesh>
          ))}
        </group>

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

        {/* Confirmed 7.4V 2S Battery Pack Assembly mounted on Lower Deck Top (y = 0.347) */}
        <group position={[0, 0.391, 0.18]} {...makePointerProps('battery')}>
          {/* Anti-slip closed-cell neoprene pad */}
          <mesh position={[0, -0.04, 0]}>
            <boxGeometry args={[0.25, 0.008, 0.35]} />
            <meshStandardMaterial color="#14171A" roughness={0.92} />
          </mesh>
          {/* Twin cylindrical 18650 cell contours wrapped in blue industrial heat-shrink */}
          {[-0.048, 0.048].map((xCell, idx) => (
            <mesh key={idx} castShadow receiveShadow position={[xCell, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.043, 0.043, 0.315, 20]} />
              <meshPhysicalMaterial
                color={batterySelected ? '#2B629E' : '#1E4D82'}
                roughness={0.36}
                metalness={0.12}
                clearcoat={0.22}
                clearcoatRoughness={0.38}
                envMapIntensity={quality.envMapIntensity}
              />
            </mesh>
          ))}
          {/* Flat bridging wrap connecting twin cells */}
          <mesh castShadow receiveShadow position={[0, 0, 0]}>
            <boxGeometry args={[0.096, 0.078, 0.315]} />
            <meshPhysicalMaterial
              color={batterySelected ? '#2B629E' : '#1E4D82'}
              roughness={0.36}
              metalness={0.12}
              clearcoat={0.22}
            />
          </mesh>
          {/* End BMS protection strip + welded nickel tab accents */}
          <mesh position={[0, 0, 0.161]}>
            <boxGeometry args={[0.175, 0.068, 0.01]} />
            <meshStandardMaterial color="#1C3325" roughness={0.55} />
          </mesh>
          {[-0.048, 0.048].map((xTab, i) => (
            <mesh key={i} position={[xTab, 0, 0.167]}>
              <boxGeometry args={[0.036, 0.044, 0.004]} />
              <meshStandardMaterial color="#CFD4DA" roughness={0.24} metalness={0.9} />
            </mesh>
          ))}
          {/* Tucked white 3-pin JST-XH 2S balance plug */}
          <mesh position={[-0.098, -0.015, 0.09]}>
            <boxGeometry args={[0.022, 0.024, 0.046]} />
            <meshStandardMaterial color="#EFECE4" roughness={0.48} />
          </mesh>
          {/* Molded power lead exit boot */}
          <mesh position={[-0.005, 0.035, 0.14]}>
            <boxGeometry args={[0.096, 0.016, 0.038]} />
            <meshStandardMaterial color="#191D21" roughness={0.68} />
          </mesh>
          {/* Woven nylon battery retention strap + stainless cinch clip */}
          <mesh position={[0, 0.003, -0.02]}>
            <boxGeometry args={[0.205, 0.09, 0.085]} />
            <meshStandardMaterial
              color={batterySelected ? '#D97736' : '#171A1E'}
              roughness={0.86}
            />
          </mesh>
          <mesh position={[0, 0.049, -0.02]}>
            <boxGeometry args={[0.045, 0.006, 0.094]} />
            <meshStandardMaterial color="#B8BEC6" roughness={0.26} metalness={0.9} />
          </mesh>
        </group>

        {/* L298N HW-095 Dual Motor Driver Module (PCB y = 0.584) */}
        <group position={[0, 0.584, 0.2]} {...makePointerProps('l298n')}>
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
              color={
                l298nSelected ? '#E09B6B' : textures.l298nPcbTex ? '#FFFFFF' : '#A4261E'
              }
              map={textures.l298nPcbTex}
              roughness={0.48}
              metalness={0.1}
              clearcoat={0.18}
              clearcoatRoughness={0.4}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

          {/* Black Anodized Extruded Aluminum 7-Fin Heatsink + L298N Multiwatt-15 IC + Pins */}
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
          <mesh castShadow position={[0, 0.05, -0.044]}>
            <boxGeometry args={[0.135, 0.068, 0.02]} />
            <meshStandardMaterial color="#15181C" roughness={0.44} metalness={0.08} />
          </mesh>
          <mesh position={[0, 0.068, -0.056]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 0.003, 12]} />
            <meshStandardMaterial color="#D6DBE0" roughness={0.22} metalness={0.94} />
          </mesh>
          <mesh position={[0, 0.068, -0.061]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.011, 0.011, 0.008, 8]} />
            <meshStandardMaterial color="#CFD4DA" roughness={0.18} metalness={0.95} />
          </mesh>
          {quality.enableFinePassives &&
            [-3, -2, -1, 0, 1, 2, 3].map((pIdx) => (
              <mesh key={pIdx} position={[pIdx * 0.016, 0.015, -0.054]}>
                <boxGeometry args={[0.005, 0.014, 0.005]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
              </mesh>
            ))}

          {/* Left & Right 2-Pin Blue Screw Terminals (OUT1/OUT2 & OUT3/OUT4) + Copper Ferrules */}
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
                  <mesh position={[xPos < 0 ? -0.033 : 0.033, -0.012, 0]}>
                    <boxGeometry args={[0.004, 0.02, 0.028]} />
                    <meshStandardMaterial color="#14171A" roughness={0.85} />
                  </mesh>
                  {/* Crimped brass wire ferrule sleeve inside clamp opening */}
                  <mesh
                    position={[xPos < 0 ? -0.036 : 0.036, -0.012, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry args={[0.006, 0.006, 0.012, 8]} />
                    <meshStandardMaterial color="#C87E32" roughness={0.3} metalness={0.88} />
                  </mesh>
                </group>
              ))}
            </group>
          ))}

          {/* Rear 3-Pin Blue Power Screw Terminal (+7.4V / GND / +5V) */}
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

          {/* 8 Flyback Protection Diodes */}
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

        {/* ESP32-S3 Mini Controller Module (PCB y = 0.582) */}
        <group position={[0, 0.582, -0.34]} {...makePointerProps('esp32')}>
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

          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.25, 0.018, 0.38]} />
            <meshPhysicalMaterial
              color={
                esp32Selected ? '#D99E76' : textures.esp32PcbTex ? '#FFFFFF' : '#1B2027'
              }
              map={textures.esp32PcbTex}
              roughness={0.5}
              metalness={0.14}
              clearcoat={0.14}
              clearcoatRoughness={0.48}
              envMapIntensity={quality.envMapIntensity}
            />
          </mesh>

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
          {GPIO_WIRE_SPECS.map((spec, idx) => (
            <mesh key={idx} castShadow geometry={geometries.gpioTubes[idx]}>
              <meshStandardMaterial color={spec.color} roughness={0.46} metalness={0.04} />
            </mesh>
          ))}

          <mesh castShadow geometry={geometries.batteryPos}>
            <meshStandardMaterial color="#C7463D" roughness={0.48} />
          </mesh>
          <mesh castShadow geometry={geometries.batteryNeg}>
            <meshStandardMaterial color="#1C2025" roughness={0.52} />
          </mesh>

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
