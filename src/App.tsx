import { Wrench } from 'lucide-react';
import { useCallback, useState } from 'react';
import { CommandHistory } from './components/CommandHistory';
import { ConnectionPanel } from './components/ConnectionPanel';
import { DirectionControls } from './components/DirectionControls';
import { EmergencyStop } from './components/EmergencyStop';
import { Header } from './components/Header';
import { SpeedControl } from './components/SpeedControl';
import { Vehicle3D } from './components/Vehicle3D';
import { VehicleStatus } from './components/VehicleStatus';
import { VirtualJoystick } from './components/VirtualJoystick';
import { useConnection } from './hooks/useConnection';
import { useTheme } from './hooks/useTheme';
import { useVehicleAnimation } from './hooks/useVehicleAnimation';
import { ESP32_DEFAULTS, type CommandSource, type MotorDirection } from './types/controller';

export function App() {
  const { themePreference, resolvedTheme, setThemePreference } = useTheme();

  const {
    ipAddress,
    setIpAddress,
    transportMode,
    setTransportMode,
    connectionTimeoutMs,
    setConnectionTimeoutMs,
    commandTimeoutMs,
    setCommandTimeoutMs,
    transportNotice,
    proxyAvailable,
    windowsWifi,
    refreshWifiDiagnostics,
    connectionStatus,
    connectionSnapshot,
    connectedDurationSec,
    browserOnline,
    motorSnapshot,
    connect,
    disconnect,
    setDirection,
    stop,
    forceStop,
    triggerEmergencyStop,
    releaseEmergencyStop,
    clearLogs,
  } = useConnection();

  const {
    cameraPreset,
    cameraResetNonce,
    poseResetNonce,
    telemetry,
    setTelemetry,
    selectCameraPreset,
    resetCamera,
    resetVehiclePose,
  } = useVehicleAnimation();

  const [speedPercent, setSpeedPercent] = useState(100);
  const [deadZone, setDeadZone] = useState<number>(ESP32_DEFAULTS.DEFAULT_DEAD_ZONE);

  const isConnected = connectionStatus === 'connected';
  const controlsDisabled = !isConnected || motorSnapshot.emergencyStopped;

  const handleJoystickDirection = useCallback(
    (dir: MotorDirection) => {
      setDirection(dir, 'joystick');
    },
    [setDirection],
  );

  const handleJoystickReleaseStop = useCallback(() => {
    stop('joystick');
  }, [stop]);

  const handleDpadReleaseStop = useCallback(
    (source: CommandSource) => {
      stop(source);
    },
    [stop],
  );

  const handleManualStop = useCallback(() => {
    forceStop('dpad');
  }, [forceStop]);

  return (
    <div className="robotics-grid-bg min-h-screen text-[var(--text-primary)] xl:h-screen xl:overflow-hidden">
      <div className="mx-auto flex h-full max-w-[1920px] flex-col gap-2 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {/* HEADER */}
        <Header
          connectionSnapshot={connectionSnapshot}
          connectedDurationSec={connectedDurationSec}
          browserOnline={browserOnline}
          windowsWifi={windowsWifi}
          emergencyStopped={motorSnapshot.emergencyStopped}
          currentCommand={motorSnapshot.currentCommand}
          lastLatencyMs={motorSnapshot.lastLatencyMs}
          ipAddress={ipAddress}
          transportMode={transportMode}
          themePreference={themePreference}
          onThemePreferenceChange={setThemePreference}
          onTriggerEmergencyStop={triggerEmergencyStop}
        />

        {/* MAIN 3-COLUMN SINGLE-SCREEN WORKSPACE */}
        <main className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-[295px_minmax(0,1fr)] xl:grid-cols-[312px_minmax(0,1fr)_318px]">
          {/* LEFT COLUMN: Diagnostics, Hardware Spec, Command History */}
          <div className="flex min-h-0 flex-col gap-2">
            <ConnectionPanel
              ipAddress={ipAddress}
              onIpAddressChange={setIpAddress}
              transportMode={transportMode}
              onTransportModeChange={setTransportMode}
              connectionTimeoutMs={connectionTimeoutMs}
              onConnectionTimeoutChange={setConnectionTimeoutMs}
              commandTimeoutMs={commandTimeoutMs}
              onCommandTimeoutChange={setCommandTimeoutMs}
              transportNotice={transportNotice}
              proxyAvailable={proxyAvailable}
              browserOnline={browserOnline}
              windowsWifi={windowsWifi}
              onRefreshWifiDiagnostics={() => void refreshWifiDiagnostics()}
              connectionSnapshot={connectionSnapshot}
              connectedDurationSec={connectedDurationSec}
              snapshot={motorSnapshot}
              onConnect={() => void connect()}
              onDisconnect={() => void disconnect()}
            />

            {/* Compact Hardware Spec Strip */}
            <section className="glass-panel shrink-0 rounded-md px-3 py-2 font-mono text-[10px]">
              <div className="mb-1 flex items-center justify-between text-[var(--text-primary)]">
                <span className="flex items-center gap-1.5 font-sans text-[11px] font-semibold tracking-wider text-[var(--text-primary)] uppercase">
                  <Wrench className="h-3 w-3 text-[var(--accent)]" />
                  Hardware Config
                </span>
                <span className="font-semibold text-[var(--status-warning-text)]">
                  PWM 150/255 · 700ms TO
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[var(--text-secondary)]">
                <span>GPIO 4–7 IN · 8–9 EN · 7.4V</span>
                <span>1-Side Stop Diff</span>
              </div>
            </section>

            <CommandHistory logs={motorSnapshot.commandLogs} onClearLogs={clearLogs} />
          </div>

          {/* CENTER COLUMN: Large Interactive 3D Rover Viewport */}
          <div className="flex min-h-0 flex-col">
            <Vehicle3D
              commandedDirection={motorSnapshot.currentCommand}
              connectionStatus={connectionStatus}
              manuallyDisconnected={connectionSnapshot.manuallyDisconnected}
              connectionLost={connectionSnapshot.connectionLost}
              emergencyStopped={motorSnapshot.emergencyStopped}
              snapshot={motorSnapshot}
              cameraPreset={cameraPreset}
              cameraResetNonce={cameraResetNonce}
              poseResetNonce={poseResetNonce}
              telemetry={telemetry}
              theme={resolvedTheme}
              onTelemetryUpdate={setTelemetry}
              onSelectPreset={selectCameraPreset}
              onResetCamera={resetCamera}
              onResetPose={resetVehiclePose}
            />
          </div>

          {/* RIGHT COLUMN: Virtual Joystick, Directional Pad, Speed Preview, Emergency Stop */}
          <div className="flex min-h-0 flex-col gap-2 lg:col-span-2 xl:col-span-1">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-1">
              <VirtualJoystick
                disabled={controlsDisabled}
                emergencyStopped={motorSnapshot.emergencyStopped}
                connected={isConnected}
                deadZone={deadZone}
                onDeadZoneChange={setDeadZone}
                onDirectionChange={handleJoystickDirection}
                onReleaseStop={handleJoystickReleaseStop}
              />

              <DirectionControls
                disabled={controlsDisabled}
                currentCommand={motorSnapshot.currentCommand}
                isKeepAliveActive={motorSnapshot.isKeepAliveActive}
                onDirectionPress={setDirection}
                onReleaseStop={handleDpadReleaseStop}
                onManualStop={handleManualStop}
                onTriggerEmergencyStop={triggerEmergencyStop}
              />
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-1">
              <SpeedControl speedPercent={speedPercent} onSpeedChange={setSpeedPercent} />

              <EmergencyStop
                emergencyStopped={motorSnapshot.emergencyStopped}
                connected={isConnected}
                onTriggerEmergencyStop={triggerEmergencyStop}
                onReleaseEmergencyStop={releaseEmergencyStop}
                onManualStop={handleManualStop}
              />
            </div>
          </div>
        </main>

        {/* BOTTOM STATUS STRIP */}
        <VehicleStatus
          connectionSnapshot={connectionSnapshot}
          connectedDurationSec={connectedDurationSec}
          browserOnline={browserOnline}
          windowsWifi={windowsWifi}
          snapshot={motorSnapshot}
        />
      </div>
    </div>
  );
}

export default App;
