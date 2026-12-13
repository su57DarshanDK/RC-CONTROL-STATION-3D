import { useCallback, useState } from 'react';
import type { CameraPreset, VehicleAnimationTelemetry } from '../types/controller';

const INITIAL_TELEMETRY: VehicleAnimationTelemetry = {
  commandedDirection: 's',
  positionX: 0,
  positionZ: 0,
  headingDeg: 0,
  leftWheelState: 'stop',
  rightWheelState: 'stop',
  isMoving: false,
};

export function useVehicleAnimation() {
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('threeQuarter');
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [poseResetNonce, setPoseResetNonce] = useState(0);
  const [telemetry, setTelemetry] = useState<VehicleAnimationTelemetry>(INITIAL_TELEMETRY);

  const selectCameraPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraResetNonce((n) => n + 1);
  }, []);

  const resetCamera = useCallback(() => {
    setCameraPreset('threeQuarter');
    setCameraResetNonce((n) => n + 1);
  }, []);

  const resetVehiclePose = useCallback(() => {
    setPoseResetNonce((n) => n + 1);
  }, []);

  return {
    cameraPreset,
    cameraResetNonce,
    poseResetNonce,
    telemetry,
    setTelemetry,
    selectCameraPreset,
    resetCamera,
    resetVehiclePose,
  };
}
