import {
  COMMAND_ENDPOINTS,
  type EndpointVerification,
  type Esp32CommandResult,
  type Esp32ConnectionConfig,
  type MotorDirection,
  type WindowsWifiDiagnostics,
} from '../types/controller';

export function normalizeEsp32Host(rawInput: string): string {
  return rawInput
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .trim();
}

export function isValidEsp32Host(rawInput: string): boolean {
  const host = normalizeEsp32Host(rawInput);
  if (!host) return false;

  const colonIdx = host.lastIndexOf(':');
  const hostname = colonIdx > -1 ? host.slice(0, colonIdx) : host;
  const port = colonIdx > -1 ? host.slice(colonIdx + 1) : '';
  if (port && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
    return false;
  }

  if (hostname === 'localhost' || hostname.endsWith('.local')) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!ipv4Match) return false;

  const octets = ipv4Match.slice(1).map(Number);
  return octets.every((n) => n >= 0 && n <= 255);
}

export async function checkProxyAvailability(timeoutMs = 1000): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('/api/proxy-health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchWindowsWifiDiagnostics(
  timeoutMs = 1500,
): Promise<WindowsWifiDiagnostics | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('/api/wifi-status', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as WindowsWifiDiagnostics;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function performEsp32Get(
  config: Esp32ConnectionConfig,
  endpoint: string,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Esp32CommandResult> {
  const cleanHost = normalizeEsp32Host(config.ipAddress);
  if (!isValidEsp32Host(cleanHost)) {
    return {
      ok: false,
      httpStatus: null,
      responseText: '',
      latencyMs: null,
      opaque: false,
      aborted: false,
      timedOut: false,
      errorCode: 'INVALID_HOST',
      error: `Invalid ESP32 IP or hostname "${config.ipAddress}"`,
    };
  }

  const timeoutController = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => timeoutController.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      return {
        ok: false,
        httpStatus: null,
        responseText: '',
        latencyMs: null,
        opaque: false,
        aborted: true,
        timedOut: false,
        errorCode: 'CANCELLED',
        error: 'Request superseded',
      };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  // Client fetch timeout gets slight margin over proxy timeout so proxy JSON errors arrive cleanly
  const clientTimeoutMs = config.transportMode === 'proxy' ? timeoutMs + 250 : timeoutMs;
  const timeoutHandle = globalThis.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, clientTimeoutMs);

  const startedAt = performance.now();

  try {
    if (config.transportMode === 'proxy') {
      const response = await fetch(`/api/esp32${endpoint}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'X-ESP32-Host': cleanHost,
          'X-ESP32-Timeout': String(timeoutMs),
        },
        signal: timeoutController.signal,
      });

      const latencyHeader = response.headers.get('X-Proxy-Latency-Ms');
      const measuredLatency = latencyHeader
        ? Number(latencyHeader)
        : Math.round(performance.now() - startedAt);
      const text = await response.text();

      if (!response.ok) {
        let parsedError = text || `HTTP ${response.status}`;
        let errorCode = `HTTP_${response.status}`;
        try {
          const json = JSON.parse(text) as { error?: string; code?: string };
          if (json.error) parsedError = json.error;
          if (json.code) errorCode = json.code;
        } catch {
          // Non-JSON error text from ESP32 (e.g. 400 Invalid command or 404)
          if (response.status >= 400 && response.status < 500) {
            parsedError = `HTTP ${response.status}: ${text.trim() || response.statusText}`;
          }
        }
        return {
          ok: false,
          httpStatus: response.status,
          responseText: text.trim(),
          latencyMs: Number.isFinite(measuredLatency)
            ? measuredLatency
            : Math.round(performance.now() - startedAt),
          opaque: false,
          aborted: false,
          timedOut: response.status === 504 || errorCode === 'ETIMEDOUT',
          errorCode,
          error: parsedError,
        };
      }

      return {
        ok: true,
        httpStatus: response.status,
        responseText: text.trim() || 'OK',
        latencyMs: Number.isFinite(measuredLatency)
          ? measuredLatency
          : Math.round(performance.now() - startedAt),
        opaque: false,
        aborted: false,
        timedOut: false,
      };
    }

    if (config.transportMode === 'direct-cors') {
      const response = await fetch(`http://${cleanHost}${endpoint}`, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        signal: timeoutController.signal,
      });

      const latencyMs = Math.round(performance.now() - startedAt);
      const text = await response.text();
      if (!response.ok) {
        return {
          ok: false,
          httpStatus: response.status,
          responseText: text.trim(),
          latencyMs,
          opaque: false,
          aborted: false,
          timedOut: false,
          errorCode: `HTTP_${response.status}`,
          error: `HTTP ${response.status} from ${cleanHost}: ${text.trim() || response.statusText}`,
        };
      }

      return {
        ok: true,
        httpStatus: response.status,
        responseText: text.trim() || 'OK',
        latencyMs,
        opaque: false,
        aborted: false,
        timedOut: false,
      };
    }

    // direct-no-cors diagnostic fallback: sends GET, response is opaque
    const response = await fetch(`http://${cleanHost}${endpoint}`, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: timeoutController.signal,
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    const isOpaque = response.type === 'opaque';

    return {
      ok: true,
      httpStatus: isOpaque ? null : response.status,
      responseText: isOpaque ? 'OPAQUE (no-cors: HTTP status unreadable)' : 'OK',
      latencyMs,
      opaque: isOpaque,
      aborted: false,
      timedOut: false,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    if (externalSignal?.aborted && !timedOut) {
      return {
        ok: false,
        httpStatus: null,
        responseText: '',
        latencyMs,
        opaque: false,
        aborted: true,
        timedOut: false,
        errorCode: 'CANCELLED',
        error: 'Request superseded',
      };
    }

    if (timedOut) {
      return {
        ok: false,
        httpStatus: null,
        responseText: '',
        latencyMs,
        opaque: false,
        aborted: false,
        timedOut: true,
        errorCode: 'ETIMEDOUT',
        error: `Request timed out after ${timeoutMs}ms (${cleanHost}${endpoint})`,
      };
    }

    const message = err instanceof Error ? err.message : 'Network error';
    const isCors = config.transportMode === 'direct-cors';
    return {
      ok: false,
      httpStatus: null,
      responseText: '',
      latencyMs,
      opaque: false,
      aborted: false,
      timedOut: false,
      errorCode: isCors ? 'CORS_OR_NETWORK_ERROR' : 'NETWORK_ERROR',
      error: isCors
        ? `${message} — Browser may have blocked CORS on http://${cleanHost}${endpoint} (use Vite Proxy or no-cors).`
        : `${message} (${cleanHost}${endpoint})`,
    };
  } finally {
    globalThis.clearTimeout(timeoutHandle);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function probeRootEndpoint(
  config: Esp32ConnectionConfig,
  signal?: AbortSignal,
): Promise<Esp32CommandResult> {
  return performEsp32Get(config, '/', config.connectionTimeoutMs, signal);
}

export async function probeStatusEndpoint(
  config: Esp32ConnectionConfig,
  signal?: AbortSignal,
): Promise<Esp32CommandResult> {
  return performEsp32Get(config, '/status', config.connectionTimeoutMs, signal);
}

export async function sendMotorCommand(
  config: Esp32ConnectionConfig,
  direction: MotorDirection,
  signal?: AbortSignal,
): Promise<Esp32CommandResult> {
  const endpoint = COMMAND_ENDPOINTS[direction];
  return performEsp32Get(config, endpoint, config.commandTimeoutMs, signal);
}

function summarizeBody(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '(empty body)';
  return cleaned.length > 90 ? `${cleaned.slice(0, 90)}…` : cleaned;
}

export interface VerifyConnectionHooks {
  onProbeStart?: (endpoint: '/' | '/status') => number;
  onProbeFinish?: (commandId: number, endpoint: '/' | '/status', result: Esp32CommandResult) => void;
}

/**
 * Verifies ESP32 HTTP reachability using GET / and GET /status (both fast ~20ms health endpoints).
 * Does NOT falsely mark HTTP reachable from Wi-Fi adapter state alone.
 */
export async function verifyEsp32Connection(
  config: Esp32ConnectionConfig,
  signal?: AbortSignal,
  hooks?: VerifyConnectionHooks,
): Promise<{ connected: boolean; verification: EndpointVerification; error?: string }> {
  const rootCmdId = hooks?.onProbeStart?.('/') ?? -1;
  const rootRes = await probeRootEndpoint(config, signal);
  if (rootCmdId !== -1) {
    hooks?.onProbeFinish?.(rootCmdId, '/', rootRes);
  }

  const rootProbe = {
    endpoint: '/',
    ok: rootRes.ok,
    httpStatus: rootRes.httpStatus,
    responseText: rootRes.ok ? summarizeBody(rootRes.responseText) : null,
    latencyMs: rootRes.latencyMs,
    opaque: rootRes.opaque,
    error: rootRes.error,
    errorCode: rootRes.errorCode,
  };

  if (!rootRes.ok) {
    return {
      connected: false,
      error: rootRes.error ?? 'Failed to reach GET / on ESP32',
      verification: {
        root: rootProbe,
        status: {
          endpoint: '/status',
          ok: null,
          httpStatus: null,
          responseText: null,
          latencyMs: null,
          opaque: false,
        },
        verifiedAt: Date.now(),
        opaqueResponse: rootRes.opaque,
        note: rootRes.error ?? 'ESP32 HTTP server did not respond on GET /.',
      },
    };
  }

  const statusCmdId = hooks?.onProbeStart?.('/status') ?? -1;
  const statusRes = await probeStatusEndpoint(config, signal);
  if (statusCmdId !== -1) {
    hooks?.onProbeFinish?.(statusCmdId, '/status', statusRes);
  }

  const statusProbe = {
    endpoint: '/status',
    ok: statusRes.ok,
    httpStatus: statusRes.httpStatus,
    responseText: statusRes.ok ? statusRes.responseText.trim() : null,
    latencyMs: statusRes.latencyMs,
    opaque: statusRes.opaque,
    error: statusRes.error,
    errorCode: statusRes.errorCode,
  };

  const opaque = rootRes.opaque || statusRes.opaque;

  if (!statusRes.ok) {
    return {
      connected: false,
      error: statusRes.error ?? 'GET / responded, but GET /status failed',
      verification: {
        root: rootProbe,
        status: statusProbe,
        verifiedAt: Date.now(),
        opaqueResponse: opaque,
        note: statusRes.error ?? 'GET / responded, but GET /status failed.',
      },
    };
  }

  return {
    connected: true,
    verification: {
      root: rootProbe,
      status: statusProbe,
      verifiedAt: Date.now(),
      opaqueResponse: opaque,
      note: opaque
        ? 'No-CORS mode: packets sent, but HTTP 200 status and body are opaque/unverified.'
        : 'GET / and GET /status returned HTTP 200. Physical wheel motion remains unverified without sensors.',
    },
  };
}
