import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionManager, type ProbeFn } from '../connectionManager';
import { MotorController } from '../motorController';
import type { Esp32CommandResult, MotorDirection } from '../../types/controller';

function okResult(text = 'OK', latencyMs = 20): Esp32CommandResult {
  return {
    ok: true,
    httpStatus: 200,
    responseText: text,
    latencyMs,
    opaque: false,
    aborted: false,
    timedOut: false,
  };
}

function failResult(error = 'Request timed out', timedOut = true): Esp32CommandResult {
  return {
    ok: false,
    httpStatus: timedOut ? 504 : 502,
    responseText: '',
    latencyMs: 3000,
    opaque: false,
    aborted: false,
    timedOut,
    errorCode: timedOut ? 'ETIMEDOUT' : 'ECONNREFUSED',
    error,
  };
}

describe('ConnectionManager persistent connection, backoff & safety', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('maintains persistent connection well beyond 60 seconds with non-overlapping 5s /status checks', async () => {
    let activeProbes = 0;
    let maxConcurrentProbes = 0;
    let statusCalls = 0;

    const probeRoot: ProbeFn = vi.fn(async () => okResult('RC CAR ONLINE', 20));
    const probeStatus: ProbeFn = vi.fn(async () => {
      activeProbes += 1;
      maxConcurrentProbes = Math.max(maxConcurrentProbes, activeProbes);
      statusCalls += 1;
      await Promise.resolve();
      activeProbes -= 1;
      return okResult('PWM: OK\nMoving: NO\nWiFi: OK', 18);
    });

    const mgr = new ConnectionManager({
      probeRoot,
      probeStatus,
      stopBeforeDisconnect: vi.fn(async () => {}),
      onConnected: vi.fn(),
      onDisconnectedOrLost: vi.fn(),
      healthIntervalMs: 5000,
    });

    await mgr.connect();
    expect(mgr.getSnapshot().status).toBe('connected');
    expect(mgr.getSnapshot().esp32Online).toBe(true);
    expect(mgr.getSnapshot().httpReachable).toBe(true);

    // Advance 185 seconds (> 3 minutes, far past 60s)
    await vi.advanceTimersByTimeAsync(185000);

    expect(mgr.getSnapshot().status).toBe('connected');
    expect(mgr.getSnapshot().esp32Online).toBe(true);
    expect(statusCalls).toBeGreaterThanOrEqual(37);
    expect(maxConcurrentProbes).toBe(1);

    mgr.dispose();
  });

  it('tolerates a single transient /status glitch and recovers via exponential backoff after link loss', async () => {
    let statusShouldFail = false;

    const probeRoot: ProbeFn = vi.fn(async () => okResult('RC CAR ONLINE', 18));
    const probeStatus: ProbeFn = vi.fn(async () =>
      statusShouldFail
        ? failResult('Request timed out after 3000ms')
        : okResult('PWM: OK\nMoving: NO\nWiFi: OK', 22),
    );
    const onConnected = vi.fn();
    const onLost = vi.fn();

    const mgr = new ConnectionManager({
      probeRoot,
      probeStatus,
      stopBeforeDisconnect: vi.fn(async () => {}),
      onConnected,
      onDisconnectedOrLost: onLost,
      healthIntervalMs: 5000,
      healthConfirmDelayMs: 1000,
      reconnectBaseDelayMs: 1000,
      reconnectMaxDelayMs: 8000,
    });

    await mgr.connect();
    expect(mgr.getSnapshot().status).toBe('connected');

    // Single transient failure -> does NOT immediately disconnect
    statusShouldFail = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(mgr.getSnapshot().status).toBe('connected');
    expect(mgr.getSnapshot().consecutiveHealthFailures).toBe(1);

    // Recover before confirmation check -> stays connected seamlessly
    statusShouldFail = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(mgr.getSnapshot().status).toBe('connected');
    expect(mgr.getSnapshot().consecutiveHealthFailures).toBe(0);

    // Sustained outage -> enters RECONNECTING with exponential backoff (1s -> 2s -> 4s)
    statusShouldFail = true;
    await vi.advanceTimersByTimeAsync(5000); // fail 1
    await vi.advanceTimersByTimeAsync(1000); // fail 2 -> enters RECONNECTING
    expect(mgr.getSnapshot().status).toBe('reconnecting');
    expect(onLost).toHaveBeenCalled();

    // Fail attempts #1 (at +1s), #2 (at +2s), #3 (at +4s) -> marks connectionLost=true while still retrying
    await vi.advanceTimersByTimeAsync(1000);
    expect(mgr.getSnapshot().reconnectAttempts).toBe(1);
    expect(mgr.getSnapshot().nextRetryDelayMs).toBe(2000);

    await vi.advanceTimersByTimeAsync(2000);
    expect(mgr.getSnapshot().reconnectAttempts).toBe(2);
    expect(mgr.getSnapshot().nextRetryDelayMs).toBe(4000);

    await vi.advanceTimersByTimeAsync(4000);
    expect(mgr.getSnapshot().reconnectAttempts).toBe(3);
    expect(mgr.getSnapshot().connectionLost).toBe(true);

    // ESP32 returns -> recovers automatically on next backoff attempt (+8s)
    statusShouldFail = false;
    await vi.advanceTimersByTimeAsync(8000);
    expect(mgr.getSnapshot().status).toBe('connected');
    expect(mgr.getSnapshot().esp32Online).toBe(true);
    expect(mgr.getSnapshot().connectionLost).toBe(false);
    expect(onConnected).toHaveBeenLastCalledWith(true);

    mgr.dispose();
  });

  it('handles Wi-Fi adapter offline and immediate recovery when adapter comes back online', async () => {
    const probeRoot: ProbeFn = vi.fn(async () => okResult('RC CAR ONLINE'));
    const probeStatus: ProbeFn = vi.fn(async () => okResult('PWM: OK\nMoving: NO\nWiFi: OK'));
    const onLost = vi.fn();

    const mgr = new ConnectionManager({
      probeRoot,
      probeStatus,
      stopBeforeDisconnect: vi.fn(async () => {}),
      onConnected: vi.fn(),
      onDisconnectedOrLost: onLost,
    });

    await mgr.connect();
    expect(mgr.getSnapshot().status).toBe('connected');

    mgr.setBrowserOnline(false);
    expect(mgr.getSnapshot().status).toBe('reconnecting');
    expect(onLost).toHaveBeenCalled();

    mgr.setBrowserOnline(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(mgr.getSnapshot().status).toBe('connected');
    expect(mgr.getSnapshot().esp32Online).toBe(true);

    mgr.dispose();
  });

  it('sends STOP on manual disconnect, clears timers, and never auto-reconnects afterward', async () => {
    let statusCalls = 0;
    const stopBeforeDisconnect = vi.fn(async () => {});

    const mgr = new ConnectionManager({
      probeRoot: vi.fn(async () => okResult('RC CAR ONLINE')),
      probeStatus: vi.fn(async () => {
        statusCalls += 1;
        return okResult('PWM: OK');
      }),
      stopBeforeDisconnect,
      onConnected: vi.fn(),
      onDisconnectedOrLost: vi.fn(),
      healthIntervalMs: 5000,
    });

    await mgr.connect();
    const callsAtConnect = statusCalls;

    await mgr.disconnect();
    expect(stopBeforeDisconnect).toHaveBeenCalledTimes(1);
    expect(mgr.getSnapshot().status).toBe('disconnected');
    expect(mgr.getSnapshot().manuallyDisconnected).toBe(true);
    expect(mgr.getSnapshot().connectedSince).toBeNull();

    // Advance 60s and toggle online event -> must NEVER probe or reconnect
    mgr.setBrowserOnline(false);
    mgr.setBrowserOnline(true);
    await vi.advanceTimersByTimeAsync(60000);

    expect(statusCalls).toBe(callsAtConnect);
    expect(mgr.getSnapshot().status).toBe('disconnected');
    expect(mgr.getSnapshot().manuallyDisconnected).toBe(true);

    mgr.dispose();
  });

  it('never replays stale movement commands after reconnection', async () => {
    const sentDirs: MotorDirection[] = [];
    let statusOk = true;

    const motorCtrl = new MotorController({
      sendCommand: vi.fn(async (_cfg, dir) => {
        sentDirs.push(dir);
        return okResult('OK', 15);
      }),
      keepAliveIntervalMs: 260,
    });

    const mgr = new ConnectionManager({
      probeRoot: vi.fn(async () => okResult('RC CAR ONLINE')),
      probeStatus: vi.fn(async () =>
        statusOk ? okResult('PWM: OK') : failResult('Timeout'),
      ),
      stopBeforeDisconnect: vi.fn(async () => {
        await motorCtrl.sendStopBeforeDisconnect();
      }),
      onConnected: () => {
        motorCtrl.setConnected(true);
      },
      onDisconnectedOrLost: () => {
        motorCtrl.setConnected(false);
      },
      healthIntervalMs: 5000,
      healthConfirmDelayMs: 1000,
      reconnectBaseDelayMs: 1000,
    });

    await mgr.connect();

    // User holds FORWARD
    motorCtrl.setDirection('f', 'joystick');
    await Promise.resolve();
    expect(sentDirs).toEqual(['f']);

    // Link drops across 2 health checks
    statusOk = false;
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(mgr.getSnapshot().status).toBe('reconnecting');
    expect(motorCtrl.getSnapshot().currentCommand).toBe('s');
    expect(motorCtrl.getSnapshot().isKeepAliveActive).toBe(false);

    // Link recovers -> must NOT replay 'f'
    const sentCountBeforeRecovery = sentDirs.length;
    statusOk = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(mgr.getSnapshot().status).toBe('connected');
    expect(motorCtrl.getSnapshot().currentCommand).toBe('s');
    expect(sentDirs.length).toBe(sentCountBeforeRecovery);

    await vi.advanceTimersByTimeAsync(2000);
    expect(sentDirs.length).toBe(sentCountBeforeRecovery);

    mgr.dispose();
    motorCtrl.dispose();
  });
});
