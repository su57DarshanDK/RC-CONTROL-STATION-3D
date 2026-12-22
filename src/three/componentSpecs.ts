export type InspectableComponentId =
  | 'esp32'
  | 'l298n'
  | 'leftMotors'
  | 'rightMotors'
  | 'battery'
  | 'chassis';

export interface ComponentSpecRow {
  label: string;
  value: string;
}

export interface InspectableComponentInfo {
  id: InspectableComponentId;
  name: string;
  subsystem: string;
  specs: ComponentSpecRow[];
  note: string;
}

export const INSPECTABLE_COMPONENTS: Record<InspectableComponentId, InspectableComponentInfo> = {
  esp32: {
    id: 'esp32',
    name: 'ESP32-S3 Mini Controller',
    subsystem: 'Compute & Wi-Fi Access Point',
    specs: [
      { label: 'Wi-Fi SoftAP', value: 'RC_CAR_ESP32 · 192.168.4.1' },
      { label: 'HTTP Endpoints', value: 'GET /, /status, /cmd?m=f|b|l|r|s' },
      { label: 'PWM & Watchdog', value: 'Fixed 150/255 · 700 ms timeout' },
      { label: 'Motor GPIO Map', value: 'GPIO 4–7 (IN1–4) · GPIO 8–9 (ENA/B)' },
    ],
    note: 'Digital twin PCB layout and dimensions represent visual reference proportions; no wheel encoders attached.',
  },
  l298n: {
    id: 'l298n',
    name: 'L298N HW-095 Driver',
    subsystem: 'Dual H-Bridge Power Stage',
    specs: [
      { label: 'Logic Inputs', value: 'IN1=GPIO 4, IN2=5, IN3=6, IN4=7' },
      { label: 'PWM Enables', value: 'ENA=GPIO 8, ENB=GPIO 9 (150/255)' },
      { label: 'Drive Mode', value: '1-side-stop differential steering' },
      { label: 'Motor Channels', value: 'OUT1/2 (Left) · OUT3/4 (Right)' },
    ],
    note: 'Heatsink, IC package, and terminal geometry represent reference proportions.',
  },
  leftMotors: {
    id: 'leftMotors',
    name: 'Left TT Motor Assembly',
    subsystem: 'Left Parallel Drive Pair',
    specs: [
      { label: 'Wiring', value: '2x Yellow TT DC motors in parallel' },
      { label: 'Control Channel', value: 'L298N OUT1/OUT2 (GPIO 4, 5, 8)' },
      { label: 'Active Commands', value: 'FWD on FORWARD/RIGHT · STOP on LEFT/STOP' },
      { label: 'Feedback', value: 'Commanded state animation only' },
    ],
    note: 'Wheel, tyre, and gearbox proportions are visually modeled without caliper CAD measurements.',
  },
  rightMotors: {
    id: 'rightMotors',
    name: 'Right TT Motor Assembly',
    subsystem: 'Right Parallel Drive Pair',
    specs: [
      { label: 'Wiring', value: '2x Yellow TT DC motors in parallel' },
      { label: 'Control Channel', value: 'L298N OUT3/OUT4 (GPIO 6, 7, 9)' },
      { label: 'Active Commands', value: 'FWD on FORWARD/LEFT · STOP on RIGHT/STOP' },
      { label: 'Feedback', value: 'Commanded state animation only' },
    ],
    note: 'Wheel, tyre, and gearbox proportions are visually modeled without caliper CAD measurements.',
  },
  battery: {
    id: 'battery',
    name: '7.4V Battery Pack',
    subsystem: 'Onboard DC Power Supply',
    specs: [
      { label: 'Pack Nominal', value: '7.4V battery pack (confirmed setup)' },
      { label: 'Mounting', value: 'Lower deck bay with retention strap' },
      { label: 'Power Routing', value: 'Red/black leads to L298N terminal' },
      { label: 'Telemetry', value: 'Voltage/SOC not measured over HTTP' },
    ],
    note: 'Battery housing and cable routing represent assumed visual twin proportions.',
  },
  chassis: {
    id: 'chassis',
    name: 'Dual-Deck 4WD Chassis',
    subsystem: 'Structural Frame & Fasteners',
    specs: [
      { label: 'Construction', value: 'Upper & lower composite plates + standoffs' },
      { label: 'Brackets', value: '4 aluminum/steel T-brackets + M3 bolts' },
      { label: 'Deck Separation', value: 'Upper: Compute/Driver · Lower: 7.4V/Drive' },
      { label: 'Steering Physics', value: 'Models 1-side-stop differential drive' },
    ],
    note: 'Chassis contour, bevels, and slot placements use assumed visual proportions rather than measured blueprints.',
  },
};
