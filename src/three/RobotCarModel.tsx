import { useEffect, useMemo, type RefObject } from 'react';
import { CatmullRomCurve3, TubeGeometry, Vector3, type Group } from 'three';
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

const GPIO_WIRE_SPECS: Array<{ offsetX: number; color: string }> = [
  { offsetX: -0.06, color: '#3B76A8' }, // GPIO 4 -> IN1
  { offsetX: -0.036, color: '#32805B' }, // GPIO 5 -> IN2
  { offsetX: -0.012, color: '#D4A11E' }, // GPIO 6 -> IN3
  { offsetX: 0.012, color: '#D97736' }, // GPIO 7 -> IN4
  { offsetX: 0.036, color: '#8A5A9E' }, // GPIO 8 -> ENA
  { offsetX: 0.06, color: '#B55B6E' }, // GPIO 9 -> ENB
];

const STANDOFF_POSITIONS: Array<[number, number]> = [
  [-0.34, -0.46],
  [0.34, -0.46],
  [-0.34, 0.46],
  [0.34, 0.46],
];

const DECK_MOTOR_BOLTS: Array<[number, number]> = [
  [-0.375, -0.57],
  [-0.375, -0.51],
  [0.375, -0.57],
  [0.375, -0.51],
  [-0.375, 0.51],
  [-0.375, 0.57],
  [0.375, 0.51],
  [0.375, 0.57],
];

/**
 * High-fidelity physical 4WD TT robot rover matching the actual hardware build:
 * - Dual-deck chassis with M3 brass standoffs & stainless screws
 * - Four yellow TT geared motors + L-brackets + 4 rubber treaded wheels
 * - 2S Li-Ion power pack with retention strap & power leads
 * - L298N HW-095 dual H-bridge driver with extruded aluminum heatsink & screw terminals
 * - ESP32-S3 Mini controller with RF shield, USB-C, tactile switches & GPIO ribbon harness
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
    ? '#C7463D'
    : !connected
      ? '#73777B'
      : commandedDirection === 's'
        ? '#32805B'
        : '#D97736';

  const statusLedIntensity = !connected ? 0.08 : emergencyStopped ? 0.85 : 0.72;

  const tailLightColor =
    emergencyStopped || commandedDirection === 's'
      ? '#C7463D'
      : commandedDirection === 'b'
        ? '#B88732'
        : '#5D231E';
  const tailLightIntensity =
    emergencyStopped || commandedDirection === 's' || commandedDirection === 'b' ? 0.72 : 0.14;

  // Build physically plausible curving TubeGeometry wiring harnesses (memoized & disposed on unmount)
  const wireGeometries = useMemo(() => {
    const makeTube = (pts: Vector3[], radius = 0.0052) => {
      const curve = new CatmullRomCurve3(pts);
      return new TubeGeometry(curve, 18, radius, 7, false);
    };

    // 6-wire GPIO ribbon arching smoothly from ESP32-S3 header (z = -0.235) to L298N header (z = +0.02)
    const gpioTubes = GPIO_WIRE_SPECS.map((spec) =>
      makeTube([
        new Vector3(spec.offsetX, 0.562, -0.232),
        new Vector3(spec.offsetX * 1.12, 0.594, -0.16),
        new Vector3(spec.offsetX * 0.96, 0.594, -0.06),
        new Vector3(spec.offsetX * 0.82, 0.566, 0.018),
      ]),
    );

    // Battery red (+12V) & black (GND) leads from pack up to L298N rear blue terminal block
    const batteryPos = makeTube(
      [
        new Vector3(-0.06, 0.37, 0.38),
        new Vector3(-0.075, 0.45, 0.45),
        new Vector3(-0.048, 0.56, 0.42),
        new Vector3(-0.048, 0.582, 0.355),
      ],
      0.0068,
    );
    const batteryNeg = makeTube(
      [
        new Vector3(0.04, 0.37, 0.38),
        new Vector3(0.055, 0.45, 0.45),
        new Vector3(0.01, 0.56, 0.42),
        new Vector3(0, 0.582, 0.355),
      ],
      0.0068,
    );

    // Left motor leads (L298N OUT1/OUT2 at x=-0.165 -> slot at x=-0.24,z=0.05 -> FL & RL copper solder tabs)
    const leftFrontWire = makeTube(
      [
        new Vector3(-0.185, 0.58, 0.165),
        new Vector3(-0.24, 0.525, 0.055),
        new Vector3(-0.24, 0.42, -0.22),
        new Vector3(-0.068, 0.238, -0.54),
      ],
      0.0055,
    );
    const leftRearWire = makeTube(
      [
        new Vector3(-0.185, 0.58, 0.215),
        new Vector3(-0.245, 0.525, 0.085),
        new Vector3(-0.25, 0.42, 0.32),
        new Vector3(-0.068, 0.238, 0.54),
      ],
      0.0055,
    );

    // Right motor leads (L298N OUT3/OUT4 at x=+0.165 -> slot at x=+0.24,z=0.05 -> FR & RR copper solder tabs)
    const rightFrontWire = makeTube(
      [
        new Vector3(0.185, 0.58, 0.165),
        new Vector3(0.24, 0.525, 0.055),
        new Vector3(0.24, 0.42, -0.22),
        new Vector3(0.068, 0.238, -0.54),
      ],
      0.0055,
    );
    const rightRearWire = makeTube(
      [
        new Vector3(0.185, 0.58, 0.215),
        new Vector3(0.245, 0.525, 0.085),
        new Vector3(0.25, 0.42, 0.32),
        new Vector3(0.068, 0.238, 0.54),
      ],
      0.0055,
    );

    return {
      gpioTubes,
      batteryPos,
      batteryNeg,
      leftFrontWire,
      leftRearWire,
      rightFrontWire,
      rightRearWire,
    };
  }, []);

  useEffect(() => {
    return () => {
      wireGeometries.gpioTubes.forEach((g) => g.dispose());
      wireGeometries.batteryPos.dispose();
      wireGeometries.batteryNeg.dispose();
      wireGeometries.leftFrontWire.dispose();
      wireGeometries.leftRearWire.dispose();
      wireGeometries.rightFrontWire.dispose();
      wireGeometries.rightRearWire.dispose();
    };
  }, [wireGeometries]);

  return (
    <group>
      {/* Four Independent High-Fidelity Wheel + Yellow TT Geared Motor Assemblies */}
      <WheelAssembly
        position={[-0.43, 0.22, -0.54]}
        side="left"
        wheelRef={flWheelRef}
        driveState={leftDriveState}
      />
      <WheelAssembly
        position={[0.43, 0.22, -0.54]}
        side="right"
        wheelRef={frWheelRef}
        driveState={rightDriveState}
      />
      <WheelAssembly
        position={[-0.43, 0.22, 0.54]}
        side="left"
        wheelRef={rlWheelRef}
        driveState={leftDriveState}
      />
      <WheelAssembly
        position={[0.43, 0.22, 0.54]}
        side="right"
        wheelRef={rrWheelRef}
        driveState={rightDriveState}
      />

      {/* Sprung Dual-Deck Chassis & Electronics */}
      <group ref={chassisBodyRef}>
        {/* Lower Chassis Plate (y = 0.285 bottom flush on L-brackets -> y = 0.317 top) */}
        <mesh castShadow receiveShadow position={[0, 0.301, 0]}>
          <boxGeometry args={[0.84, 0.032, 1.48]} />
          <meshStandardMaterial color="#23282F" roughness={0.48} metalness={0.32} />
        </mesh>

        {/* Brushed Aluminum Side Edge Rails along Lower Deck */}
        {[-0.422, 0.422].map((xPos, idx) => (
          <mesh key={idx} position={[xPos, 0.301, 0]}>
            <boxGeometry args={[0.012, 0.022, 1.38]} />
            <meshStandardMaterial color="#8E959D" roughness={0.3} metalness={0.85} />
          </mesh>
        ))}

        {/* M3 Stainless Steel Screw Heads bolting Motor L-Brackets into Lower Deck */}
        {DECK_MOTOR_BOLTS.map(([x, z], idx) => (
          <mesh key={idx} position={[x, 0.319, z]}>
            <cylinderGeometry args={[0.012, 0.012, 0.006, 8]} />
            <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
          </mesh>
        ))}

        {/* Front Steel Bumper Beam & Headlamps (-Z) bolted to lower nose */}
        <group position={[0, 0.302, -0.77]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.88, 0.068, 0.07]} />
            <meshStandardMaterial color="#1C2025" roughness={0.5} metalness={0.42} />
          </mesh>
          {/* Aluminum front brush guard rail */}
          <mesh castShadow position={[0, 0.042, -0.012]}>
            <boxGeometry args={[0.52, 0.014, 0.022]} />
            <meshStandardMaterial color="#9AA0A6" roughness={0.28} metalness={0.86} />
          </mesh>
          {/* Twin warm-white micro LED headlamps in recessed bezels */}
          {[-0.27, 0.27].map((xPos, idx) => (
            <group key={idx} position={[xPos, 0.004, -0.036]}>
              <mesh>
                <boxGeometry args={[0.145, 0.036, 0.012]} />
                <meshStandardMaterial color="#363C42" roughness={0.4} metalness={0.7} />
              </mesh>
              <mesh position={[0, 0, -0.005]}>
                <boxGeometry args={[0.12, 0.024, 0.006]} />
                <meshStandardMaterial
                  color="#F5F2E8"
                  emissive="#FFF7E2"
                  emissiveIntensity={connected ? 0.58 : 0.08}
                  roughness={0.22}
                />
              </mesh>
            </group>
          ))}
        </group>

        {/* Rear Bumper & Brake/Reverse Tail Bar (+Z) */}
        <group position={[0, 0.302, 0.77]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.86, 0.064, 0.068]} />
            <meshStandardMaterial color="#1C2025" roughness={0.5} metalness={0.42} />
          </mesh>
          <mesh position={[0, 0.005, 0.036]}>
            <boxGeometry args={[0.56, 0.026, 0.01]} />
            <meshStandardMaterial
              color={tailLightColor}
              emissive={tailLightColor}
              emissiveIntensity={tailLightIntensity}
              roughness={0.32}
            />
          </mesh>
        </group>

        {/* Four Knurled Brass M3 Hex Standoffs + Bottom & Top Stainless Screws */}
        {STANDOFF_POSITIONS.map(([x, z], idx) => (
          <group key={idx}>
            <mesh castShadow position={[x, 0.402, z]}>
              <cylinderGeometry args={[0.02, 0.02, 0.172, 6]} />
              <meshStandardMaterial color="#C6922C" roughness={0.26} metalness={0.9} />
            </mesh>
            {/* Top deck countersunk hex screw */}
            <mesh position={[x, 0.521, z]}>
              <cylinderGeometry args={[0.014, 0.014, 0.007, 6]} />
              <meshStandardMaterial color="#D6DBE0" roughness={0.2} metalness={0.94} />
            </mesh>
          </group>
        ))}

        {/* Twin 18650 Li-Ion Battery Holder & Strap on Lower Deck (y = 0.317 top) */}
        <group position={[0, 0.365, 0.22]}>
          {/* Black battery cradle tray */}
          <mesh castShadow receiveShadow position={[0, -0.024, 0]}>
            <boxGeometry args={[0.42, 0.044, 0.36]} />
            <meshStandardMaterial color="#1C2025" roughness={0.68} />
          </mesh>
          {/* Two 18650 cylindrical cells wrapped in industrial blue PVC */}
          {[-0.088, 0.088].map((xCell, idx) => (
            <mesh key={idx} castShadow position={[xCell, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.046, 0.046, 0.33, 20]} />
              <meshStandardMaterial color="#234B7A" roughness={0.38} metalness={0.18} />
            </mesh>
          ))}
          {/* Woven nylon battery retention strap */}
          <mesh position={[0, 0.02, 0]}>
            <boxGeometry args={[0.44, 0.082, 0.085]} />
            <meshStandardMaterial color="#15181C" roughness={0.85} />
          </mesh>
        </group>

        {/* Upper Electronics Deck (y = 0.488 bottom -> y = 0.518 top) */}
        <mesh castShadow receiveShadow position={[0, 0.503, 0]}>
          <boxGeometry args={[0.78, 0.03, 1.32]} />
          <meshStandardMaterial color="#1C2127" roughness={0.44} metalness={0.35} />
        </mesh>

        {/* Cable Pass-Through Grommet Slots on Upper Deck */}
        {[-0.24, 0.24].map((xSlot, idx) => (
          <mesh key={idx} position={[xSlot, 0.519, 0.05]}>
            <boxGeometry args={[0.045, 0.004, 0.16]} />
            <meshStandardMaterial color="#0F1215" roughness={0.9} />
          </mesh>
        ))}

        {/* Front Sensor Mounting Bracket & Ultrasonic Housing (bolted flush on front of upper deck) */}
        <group position={[0, 0.556, -0.58]}>
          {/* Aluminum L-bracket */}
          <mesh castShadow position={[0, -0.018, 0.02]}>
            <boxGeometry args={[0.3, 0.038, 0.024]} />
            <meshStandardMaterial color="#9AA0A6" roughness={0.3} metalness={0.85} />
          </mesh>
          {/* Module PCB */}
          <mesh castShadow>
            <boxGeometry args={[0.34, 0.075, 0.018]} />
            <meshStandardMaterial color="#205480" roughness={0.48} metalness={0.18} />
          </mesh>
          {/* Dual aluminum ultrasonic barrels */}
          {[-0.088, 0.088].map((xPos, idx) => (
            <group key={idx} position={[xPos, 0, -0.026]}>
              <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.05, 0.05, 0.048, 20]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.9} />
              </mesh>
              <mesh position={[0, 0, -0.024]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.038, 0.038, 0.004, 16]} />
                <meshStandardMaterial color="#252A30" roughness={0.75} metalness={0.3} />
              </mesh>
            </group>
          ))}
        </group>

        {/* L298N HW-095 Dual Motor Driver Module mounted on 4 short nylon standoffs */}
        <group position={[0, 0.546, 0.2]}>
          {/* 4 Nylon PCB standoffs between upper deck & L298N */}
          {[
            [-0.175, -0.175],
            [0.175, -0.175],
            [-0.175, 0.175],
            [0.175, 0.175],
          ].map(([sx, sz], idx) => (
            <group key={idx}>
              <mesh position={[sx, -0.014, sz]}>
                <cylinderGeometry args={[0.012, 0.012, 0.028, 8]} />
                <meshStandardMaterial color="#2D343B" roughness={0.5} />
              </mesh>
              <mesh position={[sx, 0.013, sz]}>
                <cylinderGeometry args={[0.01, 0.01, 0.005, 6]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.2} metalness={0.92} />
              </mesh>
            </group>
          ))}

          {/* Red solder-mask L298N PCB */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.4, 0.02, 0.4]} />
            <meshStandardMaterial color="#A82922" roughness={0.54} metalness={0.14} />
          </mesh>

          {/* Extruded anodized black aluminum multi-fin heatsink (7 fins + base + L298N IC) */}
          <mesh castShadow position={[0, 0.02, 0.03]}>
            <boxGeometry args={[0.21, 0.022, 0.14]} />
            <meshStandardMaterial color="#1F242A" roughness={0.34} metalness={0.86} />
          </mesh>
          {[-0.084, -0.056, -0.028, 0, 0.028, 0.056, 0.084].map((xFin, idx) => (
            <mesh key={idx} castShadow position={[xFin, 0.072, 0.03]}>
              <boxGeometry args={[0.014, 0.108, 0.135]} />
              <meshStandardMaterial color="#252A30" roughness={0.32} metalness={0.88} />
            </mesh>
          ))}
          {/* L298N Multiwatt15 IC package clamped flush to heatsink face */}
          <mesh castShadow position={[0, 0.05, -0.048]}>
            <boxGeometry args={[0.13, 0.07, 0.022]} />
            <meshStandardMaterial color="#15181C" roughness={0.46} metalness={0.1} />
          </mesh>
          {/* Central stainless mounting screw clamping IC to heatsink */}
          <mesh position={[0, 0.068, -0.06]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.011, 0.011, 0.008, 8]} />
            <meshStandardMaterial color="#D6DBE0" roughness={0.2} metalness={0.94} />
          </mesh>

          {/* Left & Right 2-Pin Blue Screw Terminals (OUT1/2 & OUT3/4) */}
          {[-0.165, 0.165].map((xPos, idx) => (
            <group key={idx} position={[xPos, 0.034, -0.01]}>
              <mesh castShadow>
                <boxGeometry args={[0.065, 0.048, 0.14]} />
                <meshStandardMaterial color="#1F5F96" roughness={0.44} metalness={0.08} />
              </mesh>
              {[-0.034, 0.034].map((zScr, sIdx) => (
                <mesh key={sIdx} position={[0, 0.025, zScr]}>
                  <cylinderGeometry args={[0.014, 0.014, 0.006, 10]} />
                  <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
                </mesh>
              ))}
            </group>
          ))}

          {/* Rear 3-Pin Blue Power Screw Terminal (+12V / GND / +5V) */}
          <group position={[0, 0.034, 0.155]}>
            <mesh castShadow>
              <boxGeometry args={[0.17, 0.048, 0.065]} />
              <meshStandardMaterial color="#1F5F96" roughness={0.44} metalness={0.08} />
            </mesh>
            {[-0.048, 0, 0.048].map((xScr, sIdx) => (
              <mesh key={sIdx} position={[xScr, 0.025, 0]}>
                <cylinderGeometry args={[0.014, 0.014, 0.006, 10]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
              </mesh>
            ))}
          </group>

          {/* Twin Electrolytic Filtering Capacitors */}
          {[-0.085, 0.085].map((xCap, idx) => (
            <group key={idx} position={[xCap, 0.038, -0.115]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.022, 0.022, 0.056, 14]} />
                <meshStandardMaterial color="#1D2228" roughness={0.42} metalness={0.2} />
              </mesh>
              <mesh position={[0, 0.029, 0]}>
                <cylinderGeometry args={[0.02, 0.02, 0.003, 14]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.22} metalness={0.92} />
              </mesh>
            </group>
          ))}

          {/* 6-Pin Male Logic Header + Black Dupont Socket Strip (ENA, IN1-4, ENB) */}
          <mesh position={[0, 0.022, -0.18]}>
            <boxGeometry args={[0.15, 0.026, 0.028]} />
            <meshStandardMaterial color="#191C20" roughness={0.62} />
          </mesh>

          {/* Illuminated Red L298N Power LED */}
          <mesh position={[-0.12, 0.014, -0.14]}>
            <sphereGeometry args={[0.011, 10, 10]} />
            <meshStandardMaterial color="#C7463D" emissive="#C7463D" emissiveIntensity={0.75} />
          </mesh>
        </group>

        {/* ESP32-S3 Mini Controller Module mounted cleanly forward of L298N */}
        <group position={[0, 0.546, -0.34]}>
          {/* 4 Nylon PCB Standoffs & Screws */}
          {[
            [-0.11, -0.17],
            [0.11, -0.17],
            [-0.11, 0.17],
            [0.11, 0.17],
          ].map(([sx, sz], idx) => (
            <mesh key={idx} position={[sx, -0.014, sz]}>
              <cylinderGeometry args={[0.01, 0.01, 0.028, 8]} />
              <meshStandardMaterial color="#2D343B" roughness={0.5} />
            </mesh>
          ))}

          {/* Matte dark charcoal ESP32-S3 PCB */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.25, 0.018, 0.38]} />
            <meshStandardMaterial color="#1E232A" roughness={0.56} metalness={0.18} />
          </mesh>

          {/* Twin Black Header Insulators + Gold GPIO Pin Rails */}
          {[-0.1, 0.1].map((xPin, idx) => (
            <group key={idx} position={[xPin, 0.013, 0]}>
              <mesh>
                <boxGeometry args={[0.022, 0.01, 0.32]} />
                <meshStandardMaterial color="#15181C" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.008, 0]}>
                <boxGeometry args={[0.01, 0.008, 0.31]} />
                <meshStandardMaterial color="#C6922C" roughness={0.22} metalness={0.92} />
              </mesh>
            </group>
          ))}

          {/* Brushed Nickel ESP32-S3 RF Shield Can */}
          <mesh castShadow position={[0, 0.024, -0.05]}>
            <boxGeometry args={[0.156, 0.032, 0.155]} />
            <meshStandardMaterial color="#D2D7DC" roughness={0.24} metalness={0.92} />
          </mesh>

          {/* PCB Meander Wi-Fi Antenna Section */}
          <mesh position={[0, 0.01, -0.165]}>
            <boxGeometry args={[0.14, 0.004, 0.042]} />
            <meshStandardMaterial color="#C6922C" roughness={0.34} metalness={0.78} />
          </mesh>

          {/* Stainless USB-C Port & Dark Recess */}
          <mesh castShadow position={[0, 0.02, 0.165]}>
            <boxGeometry args={[0.078, 0.024, 0.055]} />
            <meshStandardMaterial color="#B8BEC6" roughness={0.24} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0.02, 0.193]}>
            <boxGeometry args={[0.056, 0.012, 0.004]} />
            <meshStandardMaterial color="#14171A" roughness={0.8} />
          </mesh>

          {/* USB-UART / LDO Regulator SMD Chip & Twin Tactile Buttons (RST / BOOT) */}
          <mesh position={[0, 0.013, 0.075]}>
            <boxGeometry args={[0.048, 0.008, 0.048]} />
            <meshStandardMaterial color="#14171A" roughness={0.45} />
          </mesh>
          {[-0.052, 0.052].map((xBtn, idx) => (
            <group key={idx} position={[xBtn, 0.014, 0.135]}>
              <mesh>
                <boxGeometry args={[0.024, 0.01, 0.018]} />
                <meshStandardMaterial color="#CFD4DA" roughness={0.25} metalness={0.88} />
              </mesh>
              <mesh position={[0, 0.007, 0]}>
                <cylinderGeometry args={[0.006, 0.006, 0.006, 10]} />
                <meshStandardMaterial color="#1A1D22" roughness={0.6} />
              </mesh>
            </group>
          ))}

          {/* Live Telemetry Status Beacon LED */}
          <mesh position={[0.068, 0.014, 0.085]}>
            <sphereGeometry args={[0.013, 12, 12]} />
            <meshStandardMaterial
              color={statusLedColor}
              emissive={statusLedColor}
              emissiveIntensity={statusLedIntensity}
            />
          </mesh>

          {/* Front Dupont Jumper Connector Plug Block */}
          <mesh position={[0, 0.018, 0.105]}>
            <boxGeometry args={[0.145, 0.024, 0.026]} />
            <meshStandardMaterial color="#191C20" roughness={0.62} />
          </mesh>
        </group>

        {/* Neat Curving 3D Wiring Harnesses */}
        <group>
          {/* 6-Wire GPIO Harness (ESP32-S3 -> L298N) */}
          {GPIO_WIRE_SPECS.map((spec, idx) => (
            <mesh key={idx} castShadow geometry={wireGeometries.gpioTubes[idx]}>
              <meshStandardMaterial color={spec.color} roughness={0.48} metalness={0.05} />
            </mesh>
          ))}

          {/* Battery Power Pair (Red +12V / Black GND -> L298N) */}
          <mesh castShadow geometry={wireGeometries.batteryPos}>
            <meshStandardMaterial color="#C7463D" roughness={0.5} />
          </mesh>
          <mesh castShadow geometry={wireGeometries.batteryNeg}>
            <meshStandardMaterial color="#1C2025" roughness={0.55} />
          </mesh>

          {/* Left & Right Motor Leads */}
          <mesh castShadow geometry={wireGeometries.leftFrontWire}>
            <meshStandardMaterial color="#D97736" roughness={0.52} />
          </mesh>
          <mesh castShadow geometry={wireGeometries.leftRearWire}>
            <meshStandardMaterial color="#252A30" roughness={0.55} />
          </mesh>
          <mesh castShadow geometry={wireGeometries.rightFrontWire}>
            <meshStandardMaterial color="#D97736" roughness={0.52} />
          </mesh>
          <mesh castShadow geometry={wireGeometries.rightRearWire}>
            <meshStandardMaterial color="#252A30" roughness={0.55} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
