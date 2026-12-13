import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotorController, type SendCommandFn } from '../motorController';
import { COMMAND_ENDPOINTS, type Esp32CommandResult, type MotorDirection } from '../../types/controller';

function okResult(text = 'OK', latencyMs = 35): Esp32CommandResult {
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

function httpErrorResult(status = 500, error = 'ESP32 internal error'): Esp32CommandResult {
  return {
    ok: false,
    httpStatus: status,
    responseText: error,
    latencyMs: 40,
    opaque: false,
    aborted: false,
    timedOut: false,
    error,
  };
}

function timeoutResult(error = 'ESP32 timed out after 900ms'): Esp32CommandResult {
  return {
    ok: false,
    httpStatus: 504,
    responseText: '',
    latencyMs: 900,
    opaque: false,
    aborted: false,
    timedOut: true,
    error,
  };
}

describe('MotorController pipeline, diagnostics, keepalive & safety', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('dispatches forward, backward, left, right, and stop and updates Command History with HTTP 200 ACKs', async () => {
    const sent: MotorDirection[] = [];
    const sendMock: SendCommandFn = vi.fn(async (_cfg, dir) => {
      sent.push(dir);
      return okResult(`ACK_${dir}`, 42);
    });

    const ctrl = new MotorController({ sendCommand: sendMock, keepAliveIntervalMs: 260 });
    ctrl.activate();
    // Simulate React StrictMode cleanup + remount
    ctrl.deactivate();
    ctrl.activate();
    ctrl.setConnected(true);

    for (const dir of ['f', 'b', 'l', 'r'] as const) {
      ctrl.setDirection(dir, 'dpad');
      await Promise.resolve();
      await Promise.resolve();
      expect(COMMAND_ENDPOINTS[dir]).toBe(`/cmd?m=${dir}`);
    }
    ctrl.forceStop('dpad');
    await Promise.resolve();
    await Promise.resolve();

    expect(sent).toEqual(['f', 'b', 'l', 'r', 's']);

    const snap = ctrl.getSnapshot();
    expect(snap.successfulRequestCount).toBe(5);
    expect(snap.failedRequestCount).toBe(0);
    expect(snap.lastHttpStatus).toBe(200);
    expect(snap.lastLatencyMs).toBe(42);
    expect(snap.lastHttpEndpoint).toBe('/cmd?m=s');
    expect(snap.commandLogs).toHaveLength(5);
    expect(snap.commandLogs.every((e) => e.status === 'HTTP ACKNOWLEDGED')).toBe(true);

    ctrl.clearLogs();
    expect(ctrl.getSnapshot().commandLogs).toHaveLength(0);
    ctrl.dispose();
  });

  it('records HTTP error and timeout responses accurately without falsely marking acknowledged', async () => {
    let mode: 'error' | 'timeout' = 'error';
    const sendMock: SendCommandFn = vi.fn(async () =>
      mode === 'error' ? httpErrorResult(502, 'Bad Gateway') : timeoutResult(),
    );

    const ctrl = new MotorController({ sendCommand: sendMock, keepAliveIntervalMs: 260 });
    ctrl.setConnected(true);

    ctrl.setDirection('f', 'dpad');
    await Promise.resolve();
    await Promise.resolve();

    let snap = ctrl.getSnapshot();
    expect(snap.failedRequestCount).toBe(1);
    expect(snap.successfulRequestCount).toBe(0);
    expect(snap.transmissionStatus).toBe('error');
    expect(snap.commandLogs[0].status).toBe('FAILED');
    expect(snap.commandLogs[0].httpStatus).toBe(502);

    mode = 'timeout';
    ctrl.setDirection('l', 'dpad');
    await Promise.resolve();
    await Promise.resolve();

    snap = ctrl.getSnapshot();
    expect(snap.failedRequestCount).toBe(2);
    expect(snap.transmissionStatus).toBe('timeout');
    expect(snap.commandLogs[0].status).toBe('FAILED');
    expect(snap.commandLogs[0].httpStatus).toBe(504);

    ctrl.dispose();
  });

  it('caps command history at 50 entries and never marks DISPATCHING as acknowledged before HTTP response', async () => {
    let resolveInFlight!: (res: Esp32CommandResult) => void;
    let blockNext = true;

    const sendMock: SendCommandFn = vi.fn(() => {
      if (blockNext) {
        blockNext = false;
        return new Promise<Esp32CommandResult>((resolve) => {
          resolveInFlight = resolve;
        });
      }
      return Promise.resolve(okResult('OK', 25));
    });

    const ctrl = new MotorController({ sendCommand: sendMock, keepAliveIntervalMs: 260 });
    ctrl.setConnected(true);

    // Before response arrives, entry must be DISPATCHING (not HTTP ACKNOWLEDGED)
    ctrl.setDirection('f', 'dpad');
    expect(ctrl.getSnapshot().commandLogs[0].status).toBe('DISPATCHING');
    expect(ctrl.getSnapshot().successfulRequestCount).toBe(0);

    resolveInFlight(okResult('OK', 30));
    await Promise.resolve();
    await Promise.resolve();
    expect(ctrl.getSnapshot().commandLogs[0].status).toBe('HTTP ACKNOWLEDGED');
    expect(ctrl.getSnapshot().successfulRequestCount).toBe(1);

    // Emit >50 commands and confirm history caps at 50
    for (let i = 0; i < 60; i += 1) {
      ctrl.setDirection(i % 2 === 0 ? 'l' : 'r', 'dpad');
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(ctrl.getSnapshot().commandLogs.length).toBe(50);
    ctrl.dispose();
  });

  it('schedules keepalive after settlement below 700ms and halts immediately on joystick release or disconnect', async () => {
    const sent: MotorDirection[] = [];
    const sendMock: SendCommandFn = vi.fn(async (_cfg, dir) => {
      sent.push(dir);
      return okResult('OK', 60);
    });

    const ctrl = new MotorController({ sendCommand: sendMock, keepAliveIntervalMs: 260 });
    ctrl.setConnected(true);

    ctrl.setDirection('f', 'joystick');
    await Promise.resolve();
    await Promise.resolve();
    expect(sent).toEqual(['f']);
    expect(ctrl.getSnapshot().keepAliveStatus).toBe('ACTIVE');

    // Keepalive cadence: 260 - 60 = 200ms after ack
    await vi.advanceTimersByTimeAsync(450);
    expect(sent.length).toBeGreaterThanOrEqual(3);
    expect(sent.every((d) => d === 'f')).toBe(true);

    // Joystick release sends STOP and halts keepalive
    ctrl.stop('joystick');
    await Promise.resolve();
    await Promise.resolve();
    const afterRelease = sent.length;
    expect(sent[afterRelease - 1]).toBe('s');
    expect(ctrl.getSnapshot().keepAliveStatus).toBe('STOPPED');

    await vi.advanceTimersByTimeAsync(1000);
    expect(sent.length).toBe(afterRelease);

    // Disconnect safety: halts movement and never auto-resumes on reconnect
    ctrl.setDirection('r', 'dpad');
    await Promise.resolve();
    ctrl.setConnected(false);
    expect(ctrl.getSnapshot().currentCommand).toBe('s');
    expect(ctrl.getSnapshot().keepAliveStatus).toBe('STOPPED');

    ctrl.setConnected(true);
    expect(ctrl.getSnapshot().currentCommand).toBe('s');
    expect(ctrl.getSnapshot().isKeepAliveActive).toBe(false);
    ctrl.dispose();
  });

  it('emergency stop sends STOP immediately, cancels timers, blocks moves, and stays stopped on release', async () => {
    const sent: MotorDirection[] = [];
    const sendMock: SendCommandFn = vi.fn(async (_cfg, dir) => {
      sent.push(dir);
      return okResult('OK', 15);
    });

    const ctrl = new MotorController({ sendCommand: sendMock, keepAliveIntervalMs: 260 });
    ctrl.setConnected(true);

    ctrl.setDirection('r', 'keyboard');
    await Promise.resolve();
    await Promise.resolve();
    expect(sent).toEqual(['r']);

    ctrl.triggerEmergencyStop();
    await Promise.resolve();
    await Promise.resolve();
    expect(ctrl.getSnapshot().emergencyStopped).toBe(true);
    expect(ctrl.getSnapshot().currentCommand).toBe('s');
    expect(sent).toEqual(['r', 's']);

    ctrl.setDirection('f', 'joystick');
    expect(ctrl.getSnapshot().transmissionStatus).toBe('blocked');
    expect(sent).toEqual(['r', 's']);

    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual(['r', 's']);

    ctrl.releaseEmergencyStop();
    expect(ctrl.getSnapshot().emergencyStopped).toBe(false);
    expect(ctrl.getSnapshot().currentCommand).toBe('s');
    ctrl.dispose();
  });

  it('logs GET / and GET /status connection probes into Command History for both HTTP 200 and timeouts', () => {
    const ctrl = new MotorController({ sendCommand: vi.fn(), keepAliveIntervalMs: 260 });

    const rootId = ctrl.recordProbeStart('/');
    ctrl.recordProbeFinish(rootId, '/', okResult('RC CAR ONLINE', 22));

    const statusId = ctrl.recordProbeStart('/status');
    ctrl.recordProbeFinish(statusId, '/status', okResult('PWM: OK\nMoving: NO\nWiFi: OK', 18));

    const failId = ctrl.recordProbeStart('/status');
    ctrl.recordProbeFinish(failId, '/status', timeoutResult('Request timed out after 3000ms'));

    const snap = ctrl.getSnapshot();
    expect(snap.successfulRequestCount).toBe(2);
    expect(snap.failedRequestCount).toBe(1);
    expect(snap.commandLogs).toHaveLength(3);
    expect(snap.commandLogs[0].endpoint).toBe('/status');
    expect(snap.commandLogs[0].status).toBe('FAILED');
    expect(snap.commandLogs[1].endpoint).toBe('/status');
    expect(snap.commandLogs[1].status).toBe('HTTP ACKNOWLEDGED');
    expect(snap.commandLogs[2].endpoint).toBe('/');
    expect(snap.commandLogs[2].status).toBe('HTTP ACKNOWLEDGED');
    ctrl.dispose();
  });
});
