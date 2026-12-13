# RC CONTROL STATION 3D — ESP32-S3 Robotics Interface

A standalone 3D React + Three.js + Vite + TypeScript + Tailwind CSS robotics control station for an existing **ESP32-S3 Mini + L298N** 4WD robot car — **with zero modifications to the uploaded Arduino firmware**.

---

## Hardware & Firmware Interface (Unchanged)

- **Controller:** ESP32-S3 Mini
- **Motor Driver:** L298N HW-095 (4 DC geared motors: 2 parallel left, 2 parallel right)
- **Existing GPIO Mapping:** `4→IN1`, `5→IN2`, `6→IN3`, `7→IN4`, `8→ENA`, `9→ENB`
- **Wi-Fi AP:**
  - SSID: `RC_CAR_ESP32`
  - Password: `12345678`
  - IP Address: `192.168.4.1`
- **Existing HTTP GET Endpoints Used:**
  - `GET /` — probes existing control webpage
  - `GET /cmd?m=f` — Forward
  - `GET /cmd?m=b` — Backward
  - `GET /cmd?m=l` — Left (left side stopped, right side forward)
  - `GET /cmd?m=r` — Right (right side stopped, left side forward)
  - `GET /cmd?m=s` — Stop
- **Firmware Constraints Respected:** `700ms` command safety timeout, fixed `150/255` PWM duty cycle.

> **Important:** The Speed Preview slider (`0–100%`) distinguishes requested preview speed from the firmware's fixed `150/255` PWM and never sends unsupported speed endpoints.

---

## Key Upgrades in RC CONTROL STATION 3D

### 1. Turning Latency Root-Cause Fix (`CommandScheduler` + Joystick)
- **Why turning lagged previously:** Blind `AbortController.abort()` calls on every direction change caused TCP socket resets/contention on the single-threaded ESP32 `WebServer`, while fixed `setInterval` keep-alives could overlap slow Wi-Fi packets and a `22%` dead zone + `8°` diagonal hysteresis delayed `f → l/r` thumb sweeps.
- **Fix implemented in `src/services/commandScheduler.ts` & `src/services/motorController.ts`:**
  - **Latest-command-wins single-slot coalescer:** Keeps at most 1 active HTTP request on the ESP32 TCP stack when healthy (no backlog, no socket contention) and dispatches the newest direction immediately upon completion (`0ms` timer wait).
  - **Bounded preemption:** Healthy fast sockets (`<60ms` for STOP, `<120ms` for turns) finish cleanly without TCP RST; stalled sockets are preempted so turning and STOP are never blocked behind stale packets.
  - **Emergency Stop fast lane:** Immediately preempts movement and fires `/cmd?m=s`.
  - **Adaptive keep-alive:** Schedules next refresh after acknowledgement (`220ms` cadence minus measured RTT, `40ms` floor), staying safely below the firmware's `700ms` timeout.
  - **Joystick responsiveness (`src/hooks/useJoystick.ts`):** Tuned to `15%` default dead zone (configurable `10–35%`) and `±4°` diagonal hysteresis for crisp `f → l/r` and `l ↔ r` switching without diagonal chatter.

### 2. Interactive 3D Robot Car Digital Twin (`src/three/`)
- Built with **Three.js + React Three Fiber + Drei** (100% local procedural geometry, works offline on `RC_CAR_ESP32`):
  - Dual-deck chassis, 4 independent wheels with tread lugs, 4 visible yellow TT geared motors, red L298N heatsink board, ESP32-S3 Mini with live status LED, headlights/brake light bar, and soft studio shadows.
  - **Synchronized differential kinematics (`VehicleAnimation.ts`):** Accurately represents one-side-stop differential steering (`LEFT` stops left wheels and spins right wheels; `RIGHT` stops right wheels and spins left wheels), chassis pitch/roll, and halts immediately on `STOP`, disconnect, or `E-STOP`.
  - **Camera Controls:** Orbit, zoom, `3/4`, `Front`, `Rear`, `Left`, `Right`, `Top`, `Reset Cam`, and `Origin`, plus a WebGL fallback view if WebGL is unavailable.
  - Clearly labeled as **commanded visual animation** (the ESP32 does not report wheel encoder telemetry).

### 3. Local CORS Proxy (`vite.config.ts`)
- Retains `/api/esp32/*` in both `npm run dev` and `npm run preview`, explicitly disabling Node HTTP keep-alive (`agent: false`, `Connection: close`) and guarding `res.on('close')` against premature teardown.

---

## Running & Testing

```bash
npm install
npm test        # Vitest unit tests (scheduler, motor controller, joystick, 3D kinematics)
npm run lint    # oxlint check
npm run build   # TypeScript + Vite production build
npm run dev     # Start local dashboard + ESP32 proxy on http://localhost:5173
npm run preview # Serve production bundle with local ESP32 proxy on http://localhost:4173
```

1. Lift all four wheels off the ground before first drive tests.
2. Connect laptop (and optional mobile browser) to Wi-Fi SSID **`RC_CAR_ESP32`** (`12345678`).
3. Open `http://localhost:5173`, keep **Local Vite Proxy** selected, and click **Connect** (`192.168.4.1`).
