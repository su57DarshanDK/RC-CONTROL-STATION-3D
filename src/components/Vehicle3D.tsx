import { Canvas } from '@react-three/fiber';
import { AlertOctagon, Box, Compass, Cpu, Info, MousePointerClick, WifiOff, X } from 'lucide-react';
import { Component, useCallback, useMemo, useState, type ReactNode } from 'react';
import { ACESFilmicToneMapping } from 'three';
import type { ResolvedTheme } from '../hooks/useTheme';
import {
  INSPECTABLE_COMPONENTS,
  type InspectableComponentId,
} from '../three/componentSpecs';
import {
  detectWebGLCapabilities,
  getStoredRenderQuality,
  persistRenderQuality,
  resolveQualityProfile,
  type RenderQualityMode,
} from '../three/renderQuality';
import { VehicleScene, type RenderStats } from '../three/VehicleScene';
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
  theme: ResolvedTheme;
  onTelemetryUpdate: (telemetry: VehicleAnimationTelemetry) => void;
  onSelectPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
  onResetPose: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class WebGLErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  ErrorBoundaryState
> {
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
    <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 bg-[var(--bg-secondary)] p-6 text-center">
      <Box className="h-10 w-10 text-[var(--text-secondary)]" />
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          3D WebGL Viewport Unavailable
        </h3>
        <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
          WebGL could not initialize here. HTTP motor control continues operating normally.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-panel)] px-4 py-3 font-mono text-xs">
        <div>
          <div className="text-[10px] text-[var(--text-secondary)]">LEFT SIDE</div>
          <div className="font-semibold text-[var(--text-primary)] uppercase">
            {telemetry.leftWheelState}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-[var(--text-secondary)]">COMMAND</div>
          <div className="font-semibold text-[var(--accent-text)]">
            {connected && !emergencyStopped ? DIRECTION_LABELS[commandedDirection] : 'STOP'}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-[var(--text-secondary)]">RIGHT SIDE</div>
          <div className="font-semibold text-[var(--text-primary)] uppercase">
            {telemetry.rightWheelState}
          </div>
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
  theme,
  onTelemetryUpdate,
  onSelectPreset,
  onResetCamera,
  onResetPose,
}: Vehicle3DProps) {
  const connected = connectionStatus === 'connected';
  const capabilities = useMemo(() => detectWebGLCapabilities(), []);
  const [qualityMode, setQualityMode] = useState<RenderQualityMode>(() =>
    getStoredRenderQuality(capabilities.recommendedMode),
  );
  const qualityProfile = useMemo(
    () => resolveQualityProfile(qualityMode, capabilities),
    [qualityMode, capabilities],
  );
  const [renderStats, setRenderStats] = useState<RenderStats | null>(null);
  const [selectedComponent, setSelectedComponent] = useState<InspectableComponentId | null>(null);

  const handleQualityChange = useCallback((mode: RenderQualityMode) => {
    setQualityMode(mode);
    setRenderStats(null);
    persistRenderQuality(mode);
  }, []);

  const handleSelectComponent = useCallback((id: InspectableComponentId) => {
    setSelectedComponent((prev) => (prev === id ? null : id));
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedComponent(null);
  }, []);

  const effectiveDirection: MotorDirection =
    connected && !emergencyStopped ? commandedDirection : 's';

  const ackVerified =
    snapshot.transmissionStatus === 'success' &&
    !snapshot.lastResponseOpaque &&
    snapshot.lastHttpStatus === 200;

  const inspectedSpec = selectedComponent ? INSPECTABLE_COMPONENTS[selectedComponent] : null;

  const wheelStatePill = (label: string, state: 'forward' | 'reverse' | 'stop') => (
    <div className="flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px]">
      <span className="text-[var(--text-secondary)]">{label}:</span>
      <span
        className={`font-semibold uppercase ${
          state === 'forward'
            ? 'text-[var(--status-success-text)]'
            : state === 'reverse'
              ? 'text-[var(--accent-text)]'
              : 'text-[var(--text-secondary)]'
        }`}
      >
        {state}
      </span>
    </div>
  );

  return (
    <section className="glass-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-md">
      {/* Top Viewport HUD Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] px-3.5 py-2 transition-colors">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
            <Box className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
            3D Rover Digital Twin
          </h2>
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
            CMD: {DIRECTION_LABELS[effectiveDirection]}
          </span>
          <span
            data-testid="gpu-telemetry-pill"
            className="hidden items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-secondary)] sm:inline-flex"
            title="Live measured browser frame rate and active GPU rendering tier"
          >
            <Cpu className="h-3 w-3 text-[var(--accent)]" />
            <span className="font-semibold text-[var(--text-primary)]">
              {qualityProfile.label}
            </span>
            <span>·</span>
            <span>
              {!capabilities.supported
                ? 'FALLBACK'
                : renderStats
                  ? `${renderStats.fps} FPS (${renderStats.frameTimeMs}ms)`
                  : 'MEASURING...'}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {wheelStatePill('L-MOTORS', telemetry.leftWheelState)}
          {wheelStatePill('R-MOTORS', telemetry.rightWheelState)}
        </div>
      </div>

      {/* Main 3D Canvas */}
      <div className="relative min-h-[320px] flex-1 bg-[var(--bg-secondary)] transition-colors xl:min-h-0">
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
          {capabilities.supported ? (
            <Canvas
              shadows
              dpr={qualityProfile.dprRange}
              gl={{
                antialias: qualityProfile.antialias,
                powerPreference: 'high-performance',
                toneMapping: ACESFilmicToneMapping,
                toneMappingExposure: 1.04,
              }}
              camera={{ position: [1.82, 1.26, 1.98], fov: 42, near: 0.1, far: 60 }}
            >
              <VehicleScene
                commandedDirection={effectiveDirection}
                connected={connected}
                emergencyStopped={emergencyStopped}
                cameraPreset={cameraPreset}
                cameraResetNonce={cameraResetNonce}
                poseResetNonce={poseResetNonce}
                theme={theme}
                quality={qualityProfile}
                selectedComponent={selectedComponent}
                onSelectComponent={handleSelectComponent}
                onClearSelection={handleClearSelection}
                onTelemetryUpdate={onTelemetryUpdate}
                onRenderStatsUpdate={setRenderStats}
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
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2.5 py-1.5 shadow-sm">
          <Compass
            className="h-4 w-4 text-[var(--accent)] transition-transform duration-150"
            style={{ transform: `rotate(${telemetry.headingDeg}deg)` }}
          />
          <div className="font-mono text-[10px] tabular-nums">
            <div className="text-[9px] font-medium text-[var(--text-secondary)]">COMMANDED POSE</div>
            <div className="font-semibold text-[var(--text-primary)]">
              HDG {String(telemetry.headingDeg).padStart(3, '0')}° · ({telemetry.positionX.toFixed(1)},{' '}
              {telemetry.positionZ.toFixed(1)})
            </div>
          </div>
        </div>

        {/* Top-Right Commanded vs Ack vs Physical Verification Truth Stack */}
        <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1 font-mono text-[10px] tabular-nums">
          <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2 py-0.5 font-semibold text-[var(--text-primary)] shadow-xs">
            COMMANDED:{' '}
            <span className="text-[var(--accent-text)]">
              {DIRECTION_LABELS[effectiveDirection]}
            </span>
          </div>
          <div
            className={`rounded border bg-[var(--surface-panel)]/95 px-2 py-0.5 font-medium shadow-xs ${
              ackVerified
                ? 'border-[var(--status-success-border)] text-[var(--status-success-text)]'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            HTTP ACK:{' '}
            {ackVerified
              ? `200 (${snapshot.lastLatencyMs ?? '?'}ms)`
              : snapshot.lastResponseOpaque
                ? 'OPAQUE'
                : 'PENDING'}
          </div>
          <div className="rounded border border-[var(--status-warning-border)] bg-[var(--surface-panel)]/95 px-2 py-0.5 font-medium text-[var(--status-warning-text)] shadow-xs">
            PHYSICAL MOTION: UNVERIFIED
          </div>
        </div>

        {/* Bottom-Left Disconnected / Simulation Note */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1.5">
          {!connected && !emergencyStopped && (
            <div className="flex items-center gap-1.5 rounded border border-[var(--status-warning-border)] bg-[var(--surface-panel)]/95 px-2.5 py-1 text-[10px] font-medium text-[var(--status-warning-text)] shadow-xs">
              <WifiOff className="h-3.5 w-3.5 text-[var(--status-warning)]" />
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
          <div className="flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2.5 py-1 text-[10px] text-[var(--text-secondary)] shadow-xs">
            <Info className="h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
            <span>Animation shows commanded differential drive (no encoders on ESP32).</span>
          </div>
        </div>

        {/* Bottom-Right Component Inspection Card / Prompt (non-blocking to controls) */}
        {inspectedSpec ? (
          <aside
            data-testid="component-inspector-panel"
            className="absolute bottom-3 right-3 z-10 w-64 rounded border border-[var(--accent)]/60 bg-[var(--surface-panel)]/95 p-2.5 shadow-md sm:w-72"
          >
            <div className="mb-1.5 flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-1.5">
              <div>
                <div className="font-mono text-[9px] font-semibold tracking-wider text-[var(--accent-text)] uppercase">
                  {inspectedSpec.subsystem}
                </div>
                <h3 className="text-xs font-bold text-[var(--text-primary)]">
                  {inspectedSpec.name}
                </h3>
              </div>
              <button
                type="button"
                data-testid="inspector-close-button"
                aria-label="Close component inspector"
                onClick={handleClearSelection}
                className="rounded border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-0.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <dl className="space-y-1 font-mono text-[10px]">
              {inspectedSpec.specs.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-2">
                  <dt className="shrink-0 text-[var(--text-secondary)]">{row.label}:</dt>
                  <dd className="text-right font-medium text-[var(--text-primary)]">{row.value}</dd>
                </div>
              ))}
            </dl>

            <p className="mt-1.5 border-t border-[var(--border-hairline)] pt-1 text-[9px] leading-snug text-[var(--text-secondary)]">
              {inspectedSpec.note}
            </p>
          </aside>
        ) : (
          <div className="pointer-events-none absolute bottom-3 right-3 hidden items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2.5 py-1 font-mono text-[10px] text-[var(--text-secondary)] shadow-xs sm:flex">
            <MousePointerClick className="h-3 w-3 text-[var(--accent)]" />
            <span>Click any 3D module to inspect specs</span>
          </div>
        )}

        {/* Emergency Stop 3D Viewport Overlay */}
        {emergencyStopped && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            style={{ backgroundColor: 'var(--scrim-bg)' }}
          >
            <div className="flex flex-col items-center gap-1.5 rounded-md border-2 border-[var(--status-error)] bg-[var(--surface-panel)] px-6 py-4 text-center shadow-lg">
              <AlertOctagon className="h-8 w-8 text-[var(--status-error-text)]" />
              <div className="text-sm font-bold tracking-[0.14em] text-[var(--status-error-text)] uppercase">
                EMERGENCY STOP LATCHED
              </div>
              <div className="font-mono text-[11px] font-medium text-[var(--text-primary)]">
                3D Drive Halted · /cmd?m=s Priority Sent
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Camera Preset, Rendering Quality & Reset Controls */}
      <Vehicle3DControls
        activePreset={cameraPreset}
        headingDeg={telemetry.headingDeg}
        qualityMode={qualityMode}
        onQualityModeChange={handleQualityChange}
        onSelectPreset={onSelectPreset}
        onResetCamera={onResetCamera}
        onResetPose={onResetPose}
      />
    </section>
  );
}
