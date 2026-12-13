import { execFile } from 'node:child_process';
import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const ALLOWED_PATHS = new Set(['/', '/status', '/cmd']);
const ALLOWED_COMMANDS = new Set(['f', 'b', 'l', 'r', 's']);

function isAllowedTargetHost(host: string): boolean {
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return false;

  // Strip optional port (e.g. 192.168.4.1:80 or 127.0.0.1:3001)
  const colonIdx = trimmed.lastIndexOf(':');
  const hostname = colonIdx > -1 ? trimmed.slice(0, colonIdx) : trimmed;
  const portStr = colonIdx > -1 ? trimmed.slice(colonIdx + 1) : '';
  if (portStr && !/^\d{1,5}$/.test(portStr)) return false;

  if (hostname === 'localhost' || hostname.endsWith('.local')) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!ipv4Match) return false;

  const octets = ipv4Match.slice(1).map(Number);
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;

  const [a, b] = octets;
  // Allow RFC1918 private LAN/AP ranges (192.168.x.x, 10.x.x.x, 172.16-31.x.x) and loopback (127.x.x.x)
  return (
    a === 192 && b === 168 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    a === 127
  );
}

function sendJson(res: ServerResponse, statusCode: number, payload: Record<string, unknown>) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function readWindowsWifiStatus(): Promise<Record<string, unknown>> {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, supported: false, reason: 'Non-Windows host' });
  }

  return new Promise((resolve) => {
    execFile('netsh', ['wlan', 'show', 'interfaces'], { timeout: 1500 }, (err, stdout) => {
      if (err) {
        resolve({ ok: false, supported: true, error: err.message });
        return;
      }
      const getField = (name: string) => {
        const match = new RegExp(`^\\s*${name}\\s*:\\s*(.+)$`, 'mi').exec(stdout);
        return match ? match[1].trim() : null;
      };
      resolve({
        ok: true,
        supported: true,
        state: getField('State'),
        ssid: getField('SSID'),
        signal: getField('Signal'),
        rssi: getField('Rssi'),
        channel: getField('Channel'),
      });
    });
  });
}

function esp32ProxyMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const rawUrl = req.url ?? '';

  if (rawUrl === '/api/proxy-health') {
    sendJson(res, 200, { ok: true, proxy: 'vite-esp32-local-proxy' });
    return;
  }

  if (rawUrl === '/api/wifi-status') {
    void readWindowsWifiStatus().then((status) => {
      if (!res.writableEnded) {
        sendJson(res, 200, status);
      }
    });
    return;
  }

  if (!rawUrl.startsWith('/api/esp32')) {
    next();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Only GET requests are supported by ESP32 firmware.' });
    return;
  }

  const targetHeader = req.headers['x-esp32-host'];
  const targetHost = typeof targetHeader === 'string' && targetHeader.trim() ? targetHeader.trim() : '192.168.4.1';

  if (!isAllowedTargetHost(targetHost)) {
    sendJson(res, 400, {
      ok: false,
      error: `Blocked invalid or non-local ESP32 host "${targetHost}". Use a private LAN IP such as 192.168.4.1.`,
    });
    return;
  }

  const relativePath = rawUrl.slice('/api/esp32'.length) || '/';
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(relativePath, `http://${targetHost}`);
  } catch {
    sendJson(res, 400, { ok: false, error: 'Malformed ESP32 request path.' });
    return;
  }

  if (!ALLOWED_PATHS.has(parsedUrl.pathname)) {
    sendJson(res, 403, {
      ok: false,
      code: 'ENDPOINT_NOT_ALLOWED',
      error: `Endpoint "${parsedUrl.pathname}" is not part of the existing ESP32 firmware API (/, /status, or /cmd).`,
    });
    return;
  }

  if (parsedUrl.pathname === '/cmd') {
    const cmd = parsedUrl.searchParams.get('m');
    if (!cmd || !ALLOWED_COMMANDS.has(cmd)) {
      sendJson(res, 400, {
        ok: false,
        code: 'INVALID_COMMAND',
        error: `Invalid motor command "${cmd ?? ''}". Allowed values: f, b, l, r, s.`,
      });
      return;
    }
  }

  const timeoutHeader = req.headers['x-esp32-timeout'];
  const parsedTimeout = typeof timeoutHeader === 'string' ? Number(timeoutHeader) : 3000;
  const timeoutMs = Number.isFinite(parsedTimeout) ? Math.min(Math.max(parsedTimeout, 300), 10000) : 3000;

  const startedAt = Date.now();
  let settled = false;
  const targetPath = `${parsedUrl.pathname}${parsedUrl.search}`;

  const proxyReq = http.request(
    {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port ? Number(parsedUrl.port) : 80,
      path: targetPath,
      method: 'GET',
      agent: false,
      timeout: timeoutMs,
      headers: {
        Connection: 'close',
        'Cache-Control': 'no-store',
      },
    },
    (proxyRes) => {
      const chunks: Buffer[] = [];
      proxyRes.on('data', (chunk: Buffer) => chunks.push(chunk));
      proxyRes.on('error', (err: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        sendJson(res, 502, {
          ok: false,
          code: err.code ?? 'RESPONSE_STREAM_ERROR',
          error: `ESP32 response stream failed for ${targetHost}${targetPath}: ${err.code ?? err.message}`,
          latencyMs: Date.now() - startedAt,
        });
      });
      proxyRes.on('end', () => {
        if (settled) return;
        settled = true;
        const latencyMs = Date.now() - startedAt;
        const body = Buffer.concat(chunks).toString('utf-8');
        res.statusCode = proxyRes.statusCode ?? 200;
        res.setHeader('Content-Type', proxyRes.headers['content-type'] ?? 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Proxy-Latency-Ms', String(latencyMs));
        res.setHeader('X-Proxy-Target', `${targetHost}${targetPath}`);
        res.end(body);
      });
    },
  );

  proxyReq.on('socket', (socket) => {
    socket.setNoDelay(true);
  });

  proxyReq.on('timeout', () => {
    if (settled) return;
    settled = true;
    proxyReq.destroy();
    sendJson(res, 504, {
      ok: false,
      code: 'ETIMEDOUT',
      error: `Request timed out after ${timeoutMs}ms (${targetHost}${targetPath})`,
      latencyMs: Date.now() - startedAt,
    });
  });

  proxyReq.on('error', (err: NodeJS.ErrnoException) => {
    if (settled) return;
    settled = true;
    const code = err.code ?? 'NETWORK_ERROR';
    const detail =
      code === 'ECONNREFUSED'
        ? `Connection refused by ${targetHost} (${code})`
        : code === 'ENETUNREACH' || code === 'EHOSTUNREACH'
          ? `Network/host unreachable at ${targetHost} (${code})`
          : `Failed to reach ${targetHost}${targetPath} (${code}: ${err.message})`;
    sendJson(res, 502, {
      ok: false,
      code,
      error: detail,
      latencyMs: Date.now() - startedAt,
    });
  });

  res.on('close', () => {
    if (!res.writableEnded && !settled) {
      settled = true;
      proxyReq.destroy();
    }
  });

  proxyReq.end();
}

function esp32LocalProxyPlugin(): Plugin {
  return {
    name: 'esp32-local-proxy',
    configureServer(server) {
      server.middlewares.use(esp32ProxyMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(esp32ProxyMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), esp32LocalProxyPlugin()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
});
