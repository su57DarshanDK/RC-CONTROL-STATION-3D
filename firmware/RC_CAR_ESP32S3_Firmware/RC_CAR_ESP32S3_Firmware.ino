#include <WiFi.h>
#include <WebServer.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>

// ============================================================
// EXISTING WI-FI & HARDWARE CONFIGURATION (PRESERVED)
// ============================================================
const char* ssid = "RC_CAR_ESP32";
const char* password = "12345678";

#define IN1 4
#define IN2 5
#define IN3 6
#define IN4 7
#define ENA 8
#define ENB 9

WebServer server(80);

const int SPEED = 150;
const int PWM_FREQ = 1000;
const int PWM_RES = 8;
const unsigned long SAFETY_TIMEOUT_MS = 700;

bool pwmReady = false;
bool moving = false;
bool testActive = false;

int currentLeft = 0;
int currentRight = 0;
unsigned long lastCommandMs = 0;
unsigned long testStopAtMs = 0;

// ============================================================
// NON-BLOCKING SERIAL DIAGNOSTIC RING BUFFER
// Prevents Arduino-ESP32 3.3.12 HWCDC host-backpressure (up to
// 20 x 100ms = 2000ms per Serial write) from stalling HTTP /cmd.
// ============================================================
static const size_t LOG_QUEUE_CAP = 24;
static const size_t LOG_LINE_MAX = 112;

char logQueue[LOG_QUEUE_CAP][LOG_LINE_MAX];
size_t logHead = 0;
size_t logTail = 0;
size_t logCount = 0;

void enqueueDiag(const char* fmt, ...) {
  char buf[LOG_LINE_MAX];
  va_list args;
  va_start(args, fmt);
  int written = vsnprintf(buf, sizeof(buf) - 2, fmt, args);
  va_end(args);

  if (written < 0) return;
  size_t len = (size_t)written;
  if (len >= sizeof(buf) - 2) {
    len = sizeof(buf) - 3;
  }
  buf[len++] = '\n';
  buf[len] = '\0';

  if (logCount == LOG_QUEUE_CAP) {
    // Drop oldest entry when USB host is not draining COM port
    logHead = (logHead + 1) % LOG_QUEUE_CAP;
    logCount--;
  }

  memcpy(logQueue[logTail], buf, len + 1);
  logTail = (logTail + 1) % LOG_QUEUE_CAP;
  logCount++;
}

void flushDiagnostics() {
  while (logCount > 0) {
    const char* line = logQueue[logHead];
    size_t len = strlen(line);
    int avail = Serial.availableForWrite();

    // If USB host isn't reading (TX buffer full), discard queued diagnostics
    // instead of ever stalling WebServer::handleClient().
    if (avail < (int)len) {
      logHead = 0;
      logTail = 0;
      logCount = 0;
      return;
    }

    Serial.write((const uint8_t*)line, len);
    logHead = (logHead + 1) % LOG_QUEUE_CAP;
    logCount--;
  }
}

// ============================================================
// MOTOR CONTROL (L298N + 4 TT DC MOTORS, 1-SIDE STOP STEERING)
// ============================================================
void stopCar(const char* reason) {
  if (pwmReady) {
    ledcWrite(ENA, 0);
    ledcWrite(ENB, 0);
  }

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);

  currentLeft = 0;
  currentRight = 0;
  moving = false;
  testActive = false;

  enqueueDiag("[MOTOR] gpio_updated cmd=STOP L=0 R=0 pwm=(0,0) reason=%s t_us=%lu", reason, micros());
}

void drive(int left, int right) {
  if (!pwmReady) {
    enqueueDiag("[ERROR] PWM unavailable -> forcing STOP");
    stopCar("pwm_unavailable");
    return;
  }

  digitalWrite(IN1, left > 0 ? HIGH : LOW);
  digitalWrite(IN2, left < 0 ? HIGH : LOW);

  digitalWrite(IN3, right > 0 ? HIGH : LOW);
  digitalWrite(IN4, right < 0 ? HIGH : LOW);

  int pwmLeft = (left == 0) ? 0 : SPEED;
  int pwmRight = (right == 0) ? 0 : SPEED;

  ledcWrite(ENA, pwmLeft);
  ledcWrite(ENB, pwmRight);

  currentLeft = left;
  currentRight = right;
  moving = (left != 0 || right != 0);
  lastCommandMs = millis();
  testActive = false;

  enqueueDiag("[MOTOR] gpio_updated L=%d R=%d pwm=(%d,%d) t_us=%lu", left, right, pwmLeft, pwmRight, micros());
}

bool processCommandChar(char c) {
  switch (c) {
    case 's':  // STOP prioritized first
      stopCar("http_s");
      return true;
    case 'f':
      drive(1, 1);
      return true;
    case 'b':
      drive(-1, -1);
      return true;
    case 'l':
      drive(0, 1);
      return true;
    case 'r':
      drive(1, 0);
      return true;
    default:
      return false;
  }
}

bool parseCommandValue(const String& raw, char& outCmd) {
  int start = 0;
  int end = (int)raw.length() - 1;
  while (start <= end && (raw[start] == ' ' || raw[start] == '\t' || raw[start] == '\r' || raw[start] == '\n')) {
    start++;
  }
  while (end >= start && (raw[end] == ' ' || raw[end] == '\t' || raw[end] == '\r' || raw[end] == '\n')) {
    end--;
  }
  if (end != start) {
    return false;
  }
  char c = raw[start];
  if (c == 'f' || c == 'b' || c == 'l' || c == 'r' || c == 's') {
    outCmd = c;
    return true;
  }
  return false;
}

// ============================================================
// SETUP & HTTP HANDLERS
// ============================================================
void setup() {
  Serial.begin(115200);
#if ARDUINO_USB_MODE && ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxBufferSize(2048);
  Serial.setTxTimeoutMs(0);
#elif ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxTimeoutMs(0);
#endif
  delay(300);

  Serial.println("\nRC CAR STARTING");

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  pinMode(ENA, OUTPUT);
  pinMode(ENB, OUTPUT);

  digitalWrite(ENA, LOW);
  digitalWrite(ENB, LOW);

  bool enaOK = ledcAttach(ENA, PWM_FREQ, PWM_RES);
  bool enbOK = ledcAttach(ENB, PWM_FREQ, PWM_RES);
  pwmReady = enaOK && enbOK;

  Serial.printf("ENA PWM: %s\n", enaOK ? "OK" : "FAILED");
  Serial.printf("ENB PWM: %s\n", enbOK ? "OK" : "FAILED");

  stopCar("boot");
  flushDiagnostics();

  WiFi.mode(WIFI_AP);
  WiFi.setSleep(false);
  bool apOK = WiFi.softAP(ssid, password);

  Serial.printf("WiFi: %s\n", apOK ? "STARTED" : "FAILED");
  Serial.println(WiFi.softAPIP());

  server.enableCORS(true);

  server.on("/", HTTP_GET, []() {
    NetworkClient client = server.client();
    client.setNoDelay(true);
    server.send(200, "text/plain", "RC CAR ONLINE");
  });

  server.on("/cmd", HTTP_GET, []() {
    unsigned long tRecv = micros();
    NetworkClient client = server.client();
    client.setNoDelay(true);

    if (!server.hasArg("m")) {
      server.send(400, "text/plain", "Missing command");
      enqueueDiag("[HTTP] req_rx=/cmd missing_m resp=400 dt_us=%lu", micros() - tRecv);
      return;
    }

    String raw = server.arg("m");
    char cmdChar = '\0';
    if (!parseCommandValue(raw, cmdChar)) {
      server.send(400, "text/plain", "Invalid command");
      enqueueDiag("[HTTP] req_rx=/cmd m=%s parsed=invalid resp=400 dt_us=%lu", raw.c_str(), micros() - tRecv);
      return;
    }

    unsigned long tParsed = micros();
    enqueueDiag("[HTTP] req_rx=/cmd m=%c parsed_us=%lu", cmdChar, tParsed - tRecv);

    processCommandChar(cmdChar);
    server.send(200, "text/plain", "OK");

    enqueueDiag("[HTTP] resp_sent=200 m=%c total_us=%lu", cmdChar, micros() - tRecv);
  });

  // Non-blocking 1.5-second diagnostic test
  server.on("/test", HTTP_GET, []() {
    NetworkClient client = server.client();
    client.setNoDelay(true);

    String raw = server.arg("m");
    char cmdChar = '\0';
    if (!parseCommandValue(raw, cmdChar) || cmdChar == 's') {
      server.send(400, "text/plain", "Invalid test command");
      return;
    }

    if (!pwmReady) {
      server.send(500, "text/plain", "PWM unavailable");
      return;
    }

    processCommandChar(cmdChar);
    testActive = true;
    testStopAtMs = millis() + 1500;
    server.send(200, "text/plain", "TEST STARTED");
  });

  server.on("/status", HTTP_GET, []() {
    NetworkClient client = server.client();
    client.setNoDelay(true);

    char statusBuf[96];
    snprintf(
      statusBuf,
      sizeof(statusBuf),
      "PWM: %s\nMoving: %s\nWiFi: OK\n",
      pwmReady ? "OK" : "FAILED",
      moving ? "YES" : "NO"
    );
    server.send(200, "text/plain", statusBuf);
  });

  server.onNotFound([]() {
    NetworkClient client = server.client();
    client.setNoDelay(true);
    String msg = "Not found: " + server.uri();
    server.send(404, "text/plain", msg);
  });

  server.begin();
  Serial.println("WEB SERVER STARTED");
  Serial.println("READY");
}

void loop() {
  server.handleClient();

  unsigned long now = millis();

  if (testActive && (long)(now - testStopAtMs) >= 0) {
    enqueueDiag("[TEST] COMPLETE");
    stopCar("test_complete");
  }

  if (moving && !testActive && (now - lastCommandMs > SAFETY_TIMEOUT_MS)) {
    enqueueDiag("[SAFETY] TIMEOUT (>700ms)");
    stopCar("safety_timeout");
  }

  flushDiagnostics();
}
