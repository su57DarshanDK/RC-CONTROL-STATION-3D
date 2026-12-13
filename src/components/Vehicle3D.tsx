import { Canvas } from '@react-three/fiber';
import { AlertOctagon, Box, Compass, Info, WifiOff } from 'lucide-react';
import { Component, useMemo, type ReactNode } from 'react';
import { VehicleScene } from '../three/VehicleScene';
import {
  DIRECTION_LABELS,
  type CameraPreset,
  type ConnectionStatus,
  type MotorControllerSnapshot,
  type MotorDirection,
  type VehicleAnimationTelemetry,
} from '../types/controller';
import { Vehicle3DControls } from './Vehicle3DControls';

interface Vehicle3DProps {
  commandedDirection: MotorDirection;
  connectionStatus: ConnectionStatus;
  manuallyDisconnected: boolean;
  connectionLost: boolean;
  emergencyStopped: boolean;
  snapshot: MotorControllerSnapshot;
  cameraPreset: CameraPreset;
  cameraResetNonce: number;
  poseResetNonce: number;
  telemetry: VehicleAnimationTelemetry;
  onTelemetryUpdate: (telemetry: VehicleAnimationTelemetry) => void;
  onSelectPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
  onResetPose: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class WebGLErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl')),
    );
  } catch {
    return false;
  }
}

function WebGLFallbackView({
  commandedDirection,
  connected,
  emergencyStopped,
  telemetry,
}: {
  commandedDirection: MotorDirection;
  connected: boolean;
  emergencyStopped: boolean;
  telemetry: VehicleAnimationTelemetry;
}) {
  return (
    <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 bg-[#030816] p-6 text-center">
      <Box className="h-10 w-10 text-cyan-400/70" />
      <div>
        <h3 className="text-sm font-semibold text-white">3D WebGL Viewport Unavailable</h3>
        <p className="mt-1 max-w-md text-xs text-slate-400">
          WebGL could not initialize here. HTTP motor control continues operating normally.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-cyan-500/20 bg-slate-900/80 px-4 py-3 font-mono text-xs">
        <div>
          <div className="text-[10px] text-slate-500">LEFT SIDE</div>
          <div className="text-cyan-300 uppercase">{telemetry.leftWheelState}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">COMMAND</div>
          <div className="text-white">
            {connected && !emergencyStopped ? DIRECTION_LABELS[commandedDirection] : 'STOP'}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">RIGHT SIDE</div>
          <div className="text-cyan-300 uppercase">{telemetry.rightWheelState}</div>
        </div>
      </div>
    </div>
  );
}

export function Vehicle3D({
  commandedDirection,
  connectionStatus,
  manuallyDisconnected,
  connectionLost,
  emergencyStopped,
  snapshot,
  cameraPreset,
  cameraResetNonce,
  poseResetNonce,
  telemetry,
  onTelemetryUpdate,
  onSelectPreset,
  onResetCamera,
  onResetPose,
}: Vehicle3DProps) {
  const connected = connectionStatus === 'connected';
  const webglAvailable = useMemo(() => detectWebGLSupport(), []);
  const effectiveDirection: MotorDirection = connected && !emergencyStopped ? commandedDirection : 's';

  const ackVerified =
    snapshot.transmissionStatus === 'success' &&
    !snapshot.lastResponseOpaque &&
    snapshot.lastHttpStatus === 200;

  const wheelStatePill = (label: string, state: 'forward' | 'reverse' | 'stop') => (
    <div className="flex items-center gap-1 rounded-md border border-slate-700/70 bg-slate-950/80 px-2 py-0.5 font-mono text-[10px]">
      <span className="text-slate-400">{label}:</span>
      <span
        className={`font-bold uppercase ${
          state === 'forward'
            ? 'text-cyan-300'
            : state === 'reverse'
              ? 'text-amber-300'
              : 'text-slate-400'
        }`}
      >
        {state}
      </span>
    </div>
  );

  return (
    <section className="glass-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
      {/* Top Viewport HUD Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-cyan-500/15 bg-slate-950/75 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/15 text-cyan-300">
            <Box className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-bold tracking-[0.12em] text-white uppercase">
            3D Rover Viewport
          </h2>
          <span className="rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
            CMD: {DIRECTION_LABELS[effectiveDirection]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {wheelStatePill('L-MOTORS', telemetry.leftWheelState)}
          {wheelStatePill('R-MOTORS', telemetry.rightWheelState)}
        </div>
      </div>

      {/* Main 3D Canvas */}
      <div className="relative min-h-[300px] flex-1 bg-[#030816] xl:min-h-0">
        <WebGLErrorBoundary
          fallback={
            <WebGLFallbackView
              commandedDirection={effectiveDirection}
              connected={connected}
              emergencyStopped={emergencyStopped}
              telemetry={telemetry}
            />
          }
        >
          {webglAvailable ? (
            <Canvas
              shadows
              dpr={[1, 2]}
              camera={{ position: [2.45, 1.8, 2.7], fov: 44, near: 0.1, far: 60 }}
            >
              <VehicleScene
                commandedDirection={effectiveDirection}
                connected={connected}
                emergencyStopped={emergencyStopped}
                cameraPreset={cameraPreset}
                cameraResetNonce={cameraResetNonce}
                poseResetNonce={poseResetNonce}
                onTelemetryUpdate={onTelemetryUpdate}
              />
            </Canvas>
          ) : (
            <WebGLFallbackView
              commandedDirection={effectiveDirection}
              connected={connected}
              emergencyStopped={emergencyStopped}
              telemetry={telemetry}
            />
          )}
        </WebGLErrorBoundary>

        {/* Top-Left Heading & Pose HUD */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-xl border border-cyan-400/20 bg-slate-950/75 px-2.5 py-1.5 backdrop-blur-md">
          <Compass
            className="h-4 w-4 text-cyan-300 transition-transform duration-150"
            style={{ transform: `rotate(${telemetry.headingDeg}deg)` }}
          />
          <div className="font-mono text-[10px]">
            <div className="text-slate-400">COMMANDED POSE</div>
            <div className="text-slate-100">
              HDG {String(telemetry.headingDeg).padStart(3, '0')}° · ({telemetry.positionX.toFixed(1)},{' '}
              {telemetry.positionZ.toFixed(1)})
            </div>
          </div>
        </div>

        {/* Top-Right Commanded vs Ack vs Physical Verification Truth Stack */}
        <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1 font-mono text-[10px]">
          <div className="rounded-lg border border-cyan-400/30 bg-slate-950/80 px-2 py-0.5 text-cyan-200 backdrop-blur-md">
            COMMANDED: {DIRECTION_LABELS[effectiveDirection]}
          </div>
          <div
            className={`rounded-lg border px-2 py-0.5 backdrop-blur-md ${
              ackVerified
                ? 'border-emerald-400/35 bg-emerald-950/75 text-emerald-200'
                : 'border-slate-700/80 bg-slate-950/80 text-slate-300'
            }`}
          >
            HTTP ACK: {ackVerified ? `200 (${snapshot.lastLatencyMs ?? '?'}ms)` : snapshot.lastResponseOpaque ? 'OPAQUE' : 'PENDING'}
          </div>
          <div className="rounded-lg border border-amber-400/30 bg-amber-950/70 px-2 py-0.5 text-amber-200 backdrop-blur-md">
            PHYSICAL MOTION: UNVERIFIED
          </div>
        </div>

        {/* Bottom-Left Disconnected / Simulation Note */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1.5">
          {!connected && !emergencyStopped && (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-slate-950/85 px-2.5 py-1 text-[10px] font-medium text-amber-200 backdrop-blur-md">
              <WifiOff className="h-3.5 w-3.5 text-amber-300" />
              {connectionStatus === 'reconnecting'
                ? connectionLost
                  ? 'CONNECTION LOST · RECONNECTING — Animation Stopped'
                  : 'RECONNECTING to ESP32 — Animation Stopped'
                : manuallyDisconnected
                  ? 'MANUALLY DISCONNECTED — Animation Stopped'
                  : connectionStatus === 'error'
                    ? 'CONNECTION LOST — Animation Stopped'
                    : 'ESP32 Disconnected — Animation Stopped'}
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md">
            <Info className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span>Animation shows commanded differential drive (no encoders on ESP32).</span>
          </div>
        </div>

        {/* Emergency Stop 3D Viewport Overlay */}
        {emergencyStopped && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-red-950/35 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-red-400/70 bg-slate-950/90 px-6 py-4 text-center shadow-[0_0_40px_rgba(239,68,68,0.45)]">
              <AlertOctagon className="h-8 w-8 animate-pulse text-red-400" />
              <div className="text-sm font-extrabold tracking-[0.16em] text-red-200 uppercase">
                EMERGENCY STOP LATCHED
              </div>
              <div className="font-mono text-[11px] text-red-300/90">
                3D Drive Halted · /cmd?m=s Priority Sent
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Camera Preset & Reset Controls */}
      <Vehicle3DControls
        activePreset={cameraPreset}
        headingDeg={telemetry.headingDeg}
        onSelectPreset={onSelectPreset}
        onResetCamera={onResetCamera}
        onResetPose={onResetPose}
      />
    </section>
  );
}
