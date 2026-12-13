import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ConnectionManager } from '../services/connectionManager';
import {
  checkProxyAvailability,
  fetchWindowsWifiDiagnostics,
  normalizeEsp32Host,
  probeRootEndpoint,
  probeStatusEndpoint,
  sendMotorCommand,
} from '../services/esp32Service';
import { MotorController } from '../services/motorController';
import {
  ESP32_DEFAULTS,
  type CommandSource,
  type MotorDirection,
  type TransportMode,
  type WindowsWifiDiagnostics,
} from '../types/controller';

export function useConnection() {
  const [ipAddress, setIpAddress] = useState<string>(ESP32_DEFAULTS.IP);
  const [transportMode, setTransportMode] = useState<TransportMode>('proxy');
  const [connectionTimeoutMs, setConnectionTimeoutMs] = useState<number>(
    ESP32_DEFAULTS.CONNECTION_TIMEOUT_MS,
  );
  const [commandTimeoutMs, setCommandTimeoutMs] = useState<number>(
    ESP32_DEFAULTS.COMMAND_TIMEOUT_MS,
  );
  const [proxyAvailable, setProxyAvailable] = useState<boolean | null>(null);
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [transportNotice, setTransportNotice] = useState<string | null>(null);
  const [windowsWifi, setWindowsWifi] = useState<WindowsWifiDiagnostics | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [controllers] = useState(() => {
    let connMgr!: ConnectionManager;

    const motorCtrl = new MotorController({
      sendCommand: sendMotorCommand,
      keepAliveIntervalMs: ESP32_DEFAULTS.KEEPALIVE_INTERVAL_MS,
      maxConsecutiveFailures: 3,
      onLinkLost: (reason) => {
        connMgr.notifyCommandLinkDegraded(reason);
      },
      onCommandSuccess: (timestamp) => {
        connMgr.notifyCommandSuccess(timestamp);
      },
    });

    connMgr = new ConnectionManager({
      probeRoot: probeRootEndpoint,
      probeStatus: probeStatusEndpoint,
      stopBeforeDisconnect: async () => {
        await motorCtrl.sendStopBeforeDisconnect();
      },
      onConnected: () => {
        // Never replay old movement commands after connecting or reconnecting
        motorCtrl.setConnected(true);
      },
      onDisconnectedOrLost: () => {
        motorCtrl.setConnected(false);
      },
      isMovementBusy: () => motorCtrl.isMovementActive(),
      onLogProbe: (endpoint, phase, id, result) => {
        if (phase === 'start') {
          return motorCtrl.recordProbeStart(endpoint);
        }
        if (result) {
          motorCtrl.recordProbeFinish(id, endpoint, result);
        }
        return id;
      },
    });

    return { motorCtrl, connMgr };
  });

  const { motorCtrl, connMgr } = controllers;

  const motorSnapshot = useSyncExternalStore(
    motorCtrl.subscribe,
    motorCtrl.getSnapshot,
    motorCtrl.getSnapshot,
  );

  const connectionSnapshot = useSyncExternalStore(
    connMgr.subscribe,
    connMgr.getSnapshot,
    connMgr.getSnapshot,
  );

  useEffect(() => {
    const cfg = {
      ipAddress: normalizeEsp32Host(ipAddress),
      transportMode,
      connectionTimeoutMs,
      commandTimeoutMs,
    };
    motorCtrl.updateConfig(cfg);
    connMgr.updateConfig(cfg);
  }, [ipAddress, transportMode, connectionTimeoutMs, commandTimeoutMs, motorCtrl, connMgr]);

  // Detect whether local Vite proxy is running — never silently switch transports
  useEffect(() => {
    let active = true;
    void checkProxyAvailability().then((available) => {
      if (!active) return;
      setProxyAvailable(available);
      if (!available) {
        setTransportNotice(
          'Local Vite Proxy (/api/proxy-health) is not detected. Run via "npm run dev" / "npm run preview", or manually select a Direct HTTP transport.',
        );
      } else {
        setTransportNotice(null);
      }
    });
    void fetchWindowsWifiDiagnostics().then((diag) => {
      if (active && diag) setWindowsWifi(diag);
    });
    return () => {
      active = false;
    };
  }, []);

  // Re-check Windows Wi-Fi adapter diagnostics whenever connection state changes to reconnecting/error/connected
  useEffect(() => {
    let active = true;
    void fetchWindowsWifiDiagnostics().then((diag) => {
      if (active && diag) setWindowsWifi(diag);
    });
    return () => {
      active = false;
    };
  }, [connectionSnapshot.status, connectionSnapshot.reconnectAttempts]);

  // Tick 1s session duration clock while connected or reconnecting
  useEffect(() => {
    if (connectionSnapshot.connectedSince === null) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [connectionSnapshot.connectedSince]);

  // Global browser safety listeners & StrictMode-safe lifecycle activation
  useEffect(() => {
    motorCtrl.activate();
    connMgr.activate();

    const handleSafetyStop = () => {
      motorCtrl.stop('safety');
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        motorCtrl.stop('safety');
      }
    };

    const handleOnline = () => {
      setBrowserOnline(true);
      connMgr.setBrowserOnline(true);
    };

    const handleOffline = () => {
      setBrowserOnline(false);
      motorCtrl.stop('safety');
      connMgr.setBrowserOnline(false);
    };

    window.addEventListener('blur', handleSafetyStop);
    window.addEventListener('pagehide', handleSafetyStop);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('blur', handleSafetyStop);
      window.removeEventListener('pagehide', handleSafetyStop);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      motorCtrl.deactivate();
      connMgr.deactivate();
    };
  }, [motorCtrl, connMgr]);

  const connect = useCallback(async () => {
    setNowTick(Date.now());
    await connMgr.connect();
    const diag = await fetchWindowsWifiDiagnostics();
    if (diag) setWindowsWifi(diag);
  }, [connMgr]);

  const disconnect = useCallback(async () => {
    await connMgr.disconnect();
  }, [connMgr]);

  const refreshWifiDiagnostics = useCallback(async () => {
    const diag = await fetchWindowsWifiDiagnostics();
    if (diag) setWindowsWifi(diag);
  }, []);

  const setDirection = useCallback(
    (direction: MotorDirection, source: CommandSource) => {
      motorCtrl.setDirection(direction, source);
    },
    [motorCtrl],
  );

  const stop = useCallback(
    (source: CommandSource = 'safety') => {
      motorCtrl.stop(source);
    },
    [motorCtrl],
  );

  const forceStop = useCallback(
    (source: CommandSource = 'dpad') => {
      motorCtrl.forceStop(source);
    },
    [motorCtrl],
  );

  const triggerEmergencyStop = useCallback(() => {
    motorCtrl.triggerEmergencyStop();
  }, [motorCtrl]);

  const releaseEmergencyStop = useCallback(() => {
    motorCtrl.releaseEmergencyStop();
  }, [motorCtrl]);

  const clearLogs = useCallback(() => {
    motorCtrl.clearLogs();
  }, [motorCtrl]);

  const connectedDurationSec =
    connectionSnapshot.connectedSince !== null
      ? Math.max(0, Math.floor((nowTick - connectionSnapshot.connectedSince) / 1000))
      : 0;

  return {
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
    connectionStatus: connectionSnapshot.status,
    connectionMessage: connectionSnapshot.statusMessage,
    connectionSnapshot,
    connectedDurationSec,
    verification: connectionSnapshot.verification,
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
  };
}
