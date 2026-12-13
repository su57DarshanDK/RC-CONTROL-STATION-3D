import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandScheduler, type SendCommandFn } from '../commandScheduler';
import { ESP32_DEFAULTS, type Esp32CommandResult, type MotorDirection } from '../../types/controller';

function okResult(latencyMs = 20): Esp32CommandResult {
  return {
    ok: true,
    httpStatus: 200,
    responseText: 'OK',
    latencyMs,
    opaque: false,
    aborted: false,
    timedOut: false,
  };
}

function makeCallbacks(sendCommand: SendCommandFn, stopPreemptMs = 120, movePreemptMs = 220) {
  const events: Array<{ type: string; id: number; dir: MotorDirection }> = [];
  const scheduler = new CommandScheduler({
    sendCommand,
    callbacks: {
      getConfig: () => ({
        ipAddress: ESP32_DEFAULTS.IP,
        transportMode: 'proxy',
        connectionTimeoutMs: ESP32_DEFAULTS.CONNECTION_TIMEOUT_MS,
        commandTimeoutMs: ESP32_DEFAULTS.COMMAND_TIMEOUT_MS,
      }),
      onQueued: (e) => events.push({ type: 'QUEUED', id: e.commandId, dir: e.direction }),
      onDispatchStart: (e) => events.push({ type: 'DISPATCHING', id: e.commandId, dir: e.direction }),
      onDispatchComplete: (e) =>
        events.push({
          type: e.result.ok ? 'HTTP ACKNOWLEDGED' : 'FAILED',
          id: e.commandId,
          dir: e.direction,
        }),
      onCancelled: (e) => events.push({ type: 'CANCELLED', id: e.commandId, dir: e.direction }),
    },
    stopPreemptMs,
    movePreemptMs,
  });
  return { scheduler, events };
}

describe('CommandScheduler pipeline, concurrency, and preemption', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prevents overlapping HTTP requests and enforces latest-command-wins with CANCELLED states', async () => {
    let activeInFlight = 0;
    let maxConcurrent = 0;
    const dispatched: MotorDirection[] = [];
    const resolvers: Array<(res: Esp32CommandResult) => void> = [];

    const sendMock: SendCommandFn = vi.fn((_cfg, dir) => {
      activeInFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, activeInFlight);
      dispatched.push(dir);
      return new Promise<Esp32CommandResult>((resolve) => {
        resolvers.push((res) => {
          activeInFlight -= 1;
          resolve(res);
        });
      });
    });

    const { scheduler, events } = makeCallbacks(sendMock);

    scheduler.schedule('f', 'joystick');
    await vi.advanceTimersByTimeAsync(20);
    scheduler.schedule('l', 'joystick');
    scheduler.schedule('r', 'joystick');

    expect(maxConcurrent).toBe(1);
    expect(dispatched).toEqual(['f']);
    expect(scheduler.getPendingDirection()).toBe('r');

    // 'l' was queued and immediately superseded/cancelled by 'r'
    expect(events.some((e) => e.type === 'QUEUED' && e.dir === 'l')).toBe(true);
    expect(events.some((e) => e.type === 'CANCELLED' && e.dir === 'l')).toBe(true);
    expect(events.some((e) => e.type === 'QUEUED' && e.dir === 'r')).toBe(true);

    resolvers[0](okResult(22));
    await Promise.resolve();
    await Promise.resolve();

    expect(dispatched).toEqual(['f', 'r']);
    expect(maxConcurrent).toBe(1);
    scheduler.dispose();
  });

  it('preempts stalled movement requests for STOP and prevents stale queued moves after STOP', async () => {
    const dispatched: MotorDirection[] = [];
    const abortedDirs: MotorDirection[] = [];

    const sendMock: SendCommandFn = vi.fn((_cfg, dir, signal) => {
      dispatched.push(dir);
      return new Promise<Esp32CommandResult>((resolve) => {
        signal?.addEventListener('abort', () => {
          abortedDirs.push(dir);
          resolve({
            ok: false,
            httpStatus: null,
            responseText: '',
            latencyMs: 120,
            opaque: false,
            aborted: true,
            timedOut: false,
          });
        });
        if (dir === 's') {
          resolve(okResult(12));
        }
      });
    });

    const { scheduler } = makeCallbacks(sendMock, 120, 220);

    scheduler.schedule('f', 'dpad');
    scheduler.schedule('r', 'dpad'); // Queued behind 'f'
    expect(scheduler.getPendingDirection()).toBe('r');

    // STOP arrives while 'f' is stalled -> cancels queued 'r' and preempts 'f' at 120ms
    await vi.advanceTimersByTimeAsync(30);
    scheduler.schedule('s', 'safety');
    expect(scheduler.getPendingDirection()).toBe('s');

    await vi.advanceTimersByTimeAsync(100);
    expect(abortedDirs).toEqual(['f']);
    expect(dispatched).toEqual(['f', 's']);
    expect(scheduler.getPendingDirection()).toBeNull();
    scheduler.dispose();
  });

  it('supports deactivate() and activate() across React StrictMode remounts without dropping commands', async () => {
    const dispatched: MotorDirection[] = [];
    const sendMock: SendCommandFn = vi.fn(async (_cfg, dir) => {
      dispatched.push(dir);
      return okResult(15);
    });

    const { scheduler } = makeCallbacks(sendMock);

    // Simulate React StrictMode mount -> cleanup -> remount
    scheduler.activate();
    scheduler.deactivate();
    scheduler.activate();

    const cmdId = scheduler.schedule('f', 'dpad');
    await Promise.resolve();

    expect(cmdId).not.toBeNull();
    expect(dispatched).toEqual(['f']);
    scheduler.dispose();
  });
});
