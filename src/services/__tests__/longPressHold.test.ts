import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionManager } from '../connectionManager';
import { MotorController, type SendCommandFn } from '../motorController';
import type { Esp32CommandResult, MotorDirection } from '../../types/controller';

function okResult(text = 'OK', latencyMs = 18): Esp32CommandResult {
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

function failResult(status = 502, error = 'Temporary proxy error'): Esp32CommandResult {
  return {
    ok: false,
    httpStatus: status,
    responseText: '',
    latencyMs: 30,
    opaque: false,
    aborted: false,
    timedOut: status === 504,
    errorCode: status === 504 ? 'ETIMEDOUT' : 'ECONNREFUSED',
    error,
  };
}

describe('Long-press 30-second holds, bounded stall recovery & STOP priority', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['r', 'RIGHT'],
    ['l', 'LEFT'],
    ['f', 'FORWARD'],
  ] as const)(
    'holds %s (%s) continuously for 30 seconds with <700ms intervals, zero /status collision, and immediate STOP on release',
    async (dir, _label) => {
      const dispatchTimes: number[] = [];
      const sentDirs: MotorDirection[] = [];
      let statusCallsDuringHold = 0;

      const sendMock: SendCommandFn = vi.fn(async (_cfg, d) => {
        dispatchTimes.push(Date.now());
        sentDirs.push(d);
        return okResult('OK', 16);
      });

      const motorCtrl = new MotorController({
        sendCommand: sendMock,
        keepAliveIntervalMs: 220,
      });

      const connMgr = new ConnectionManager({
        probeRoot: vi.fn(async () => okResult('RC CAR ONLINE', 18)),
        probeStatus: vi.fn(async () => {
          if (motorCtrl.isMovementActive()) {
            statusCallsDuringHold += 1;
          }
          return okResult('PWM: OK\nMoving: YES\nWiFi: OK', 15);
        }),
        stopBeforeDisconnect: vi.fn(async () => {}),
        onConnected: () => motorCtrl.setConnected(true),
        onDisconnectedOrLost: () => motorCtrl.setConnected(false),
        isMovementBusy: () => motorCtrl.isMovementActive(),
        healthIntervalMs: 5000,
      });

      await connMgr.connect();

      // Hold for full 30 seconds (30,000 ms)
      motorCtrl.setDirection(dir, 'dpad');
      await vi.advanceTimersByTimeAsync(30000);

      // Zero colliding GET /status checks fired during the 30-second movement hold
      expect(statusCallsDuringHold).toBe(0);
      expect(motorCtrl.getSnapshot().currentCommand).toBe(dir);
      expect(sentDirs.every((d) => d === dir)).toBe(true);
      expect(dispatchTimes.length).toBeGreaterThan(120);

      // Every single inter-dispatch interval stayed strictly below 700ms firmware timeout
      for (let i = 1; i < dispatchTimes.length; i += 1) {
        expect(dispatchTimes[i] - dispatchTimes[i - 1]).toBeLessThan(700);
      }

      // Release control -> immediate STOP, and subsequent idle stop() calls do not flood ESP32
      motorCtrl.stop('dpad');
      await Promise.resolve();
      await Promise.resolve();
      expect(sentDirs[sentDirs.length - 1]).toBe('s');

      const countAtStop = sentDirs.length;
      motorCtrl.stop('safety');
      motorCtrl.stop('joystick');
      await vi.advanceTimersByTimeAsync(1000);
      expect(sentDirs.length).toBe(countAtStop);

      connMgr.dispose();
      motorCtrl.dispose();
    },
  );

  it('warns on delayed HTTP response (>350ms) and recovers stalled heartbeat (>480ms) before 700ms firmware timeout', async () => {
    const dispatched: Array<{ dir: MotorDirection; at: number }> = [];
    let stallFirst = true;

    const sendMock: SendCommandFn = vi.fn((_cfg, dir, signal) => {
      dispatched.push({ dir, at: Date.now() });

      // Simulate one slow/stalled response that hangs until aborted by stall watchdog
      if (stallFirst && dir === 'r') {
        stallFirst = false;
        return new Promise<Esp32CommandResult>((resolve) => {
          signal?.addEventListener('abort', () => {
            resolve({
              ok: false,
              httpStatus: null,
              responseText: '',
              latencyMs: 480,
              opaque: false,
              aborted: true,
              timedOut: false,
            });
          });
        });
      }

      return Promise.resolve(okResult('OK', 20));
    });

    const motorCtrl = new MotorController({
      sendCommand: sendMock,
      keepAliveIntervalMs: 220,
      delayedAckThresholdMs: 350,
      stallRecoveryMs: 480,
    });
    motorCtrl.setConnected(true);

    motorCtrl.setDirection('r', 'dpad');

    // At 360ms -> delayed ACK warning appears
    await vi.advanceTimersByTimeAsync(360);
    expect(motorCtrl.getSnapshot().delayedAckWarning).toContain('Delayed ACK');

    // At 490ms -> stall watchdog preempted hung socket and immediately dispatched recovery heartbeat (<700ms!)
    await vi.advanceTimersByTimeAsync(130);
    expect(motorCtrl.getSnapshot().missedHeartbeatCount).toBe(1);
    expect(dispatched.length).toBe(2);
    expect(dispatched[1].at - dispatched[0].at).toBeLessThan(700);
    expect(motorCtrl.getSnapshot().currentCommand).toBe('r');

    // Cancelled entry in Command History records cancellationReason & heartbeat interval
    const cancelledEntry = motorCtrl
      .getSnapshot()
      .commandLogs.find((e) => e.status === 'CANCELLED');
    expect(cancelledEntry?.cancellationReason).toContain('Heartbeat missed');
    expect(cancelledEntry?.heartbeatIntervalMs).toBe(220);

    motorCtrl.dispose();
  });

  it('survives a temporary proxy failure during movement hold without dropping link, then halts cleanly on sustained loss', async () => {
    let failOnce = true;
    let alwaysFail = false;

    const sendMock: SendCommandFn = vi.fn(async (_cfg, dir) => {
      if (alwaysFail) return failResult(502, 'Proxy connection error');
      if (failOnce && dir === 'l') {
        failOnce = false;
        return failResult(502, 'Temporary proxy glitch');
      }
      return okResult('OK', 20);
    });

    const onLinkLost = vi.fn();
    const motorCtrl = new MotorController({
      sendCommand: sendMock,
      keepAliveIntervalMs: 220,
      maxConsecutiveFailures: 4,
      onLinkLost,
    });
    motorCtrl.setConnected(true);

    // 1st attempt fails temporarily -> 220ms later recovers cleanly!
    motorCtrl.setDirection('l', 'dpad');
    await vi.advanceTimersByTimeAsync(300);

    expect(onLinkLost).not.toHaveBeenCalled();
    expect(motorCtrl.getSnapshot().currentCommand).toBe('l');
    expect(motorCtrl.getSnapshot().successfulRequestCount).toBeGreaterThanOrEqual(1);

    // Now simulate sustained outage (4 consecutive failures) -> trips link lost & stops
    alwaysFail = true;
    await vi.advanceTimersByTimeAsync(1500);
    expect(onLinkLost).toHaveBeenCalledTimes(1);
    expect(motorCtrl.getSnapshot().currentCommand).toBe('s');

    // Reconnecting does not replay 'l'
    alwaysFail = false;
    motorCtrl.setConnected(true);
    expect(motorCtrl.getSnapshot().currentCommand).toBe('s');
    expect(motorCtrl.getSnapshot().isKeepAliveActive).toBe(false);

    motorCtrl.dispose();
  });

  it('STOP preempts in-flight movement immediately and never waits behind slow movement', async () => {
    const sent: MotorDirection[] = [];
    const sendMock: SendCommandFn = vi.fn((_cfg, dir, signal) => {
      sent.push(dir);
      if (dir === 'l') {
        return new Promise<Esp32CommandResult>((resolve) => {
          signal?.addEventListener('abort', () =>
            resolve({
              ok: false,
              httpStatus: null,
              responseText: '',
              latencyMs: 50,
              opaque: false,
              aborted: true,
              timedOut: false,
            }),
          );
        });
      }
      return Promise.resolve(okResult('OK', 15));
    });

    const motorCtrl = new MotorController({ sendCommand: sendMock, keepAliveIntervalMs: 220 });
    motorCtrl.setConnected(true);

    motorCtrl.setDirection('l', 'dpad');
    await vi.advanceTimersByTimeAsync(50); // past 40ms stopPreemptMs

    // Releasing sends STOP immediately (preempting stalled 'l')
    motorCtrl.stop('dpad');
    await Promise.resolve();
    await Promise.resolve();

    expect(sent).toEqual(['l', 's']);
    expect(motorCtrl.getSnapshot().currentCommand).toBe('s');
    expect(motorCtrl.getSnapshot().lastSuccessfulResponse).toBe('OK');

    motorCtrl.dispose();
  });
});
