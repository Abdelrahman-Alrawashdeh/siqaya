
#include "secrets.h"

#include <Arduino.h>
#include <WiFi.h>
#include <esp_timer.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <esp_system.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <BH1750.h>
#include <Preferences.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <atomic>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <freertos/queue.h>
#include "remote_commands.h"

// ==================================================
// SIQAYA V14.0 development
// PROFESSIONAL ADAPTIVE IRRIGATION
// ESP32-S3 + BLYNK IoT
//
// Original 13 Datastreams + V19 + V20
// Serial Monitor: 115200 / Newline
// ==================================================

// ================= WIFI =================

// The network name and password live in secrets.h (git-ignored), never in this file.
const char WIFI_SSID[] = SIQAYA_WIFI_SSID;
const char WIFI_PASS[] = SIQAYA_WIFI_PASSWORD;

constexpr uint32_t WIFI_RETRY_MS = 15000UL;
constexpr uint32_t CLOUD_RETRY_MS = 10000UL;
constexpr uint32_t SIQAYA_CONNECT_TIMEOUT = 1000UL;

// Sensor telemetry: two groups.
// Complete sensor refresh approximately 60 seconds.
constexpr uint32_t CLOUD_SENSOR_INTERVAL = 30000UL;
constexpr uint32_t CLOUD_STATUS_INTERVAL = 500UL;
constexpr uint32_t CLOUD_HEARTBEAT = 60000UL;

// ================= GPIO =================

constexpr uint8_t SOIL_PIN = 4;
constexpr uint8_t LEVEL_PIN = 6;
constexpr uint8_t PH_PIN = 7;
constexpr uint8_t SDA_PIN = 8;
constexpr uint8_t SCL_PIN = 9;
constexpr uint8_t RELAY_PIN = 16;
constexpr uint8_t DHT_PIN = 17;
constexpr uint8_t DS_PIN = 18;
constexpr uint8_t LED_PIN = 21;

// Wiring of the lights. true: the lights are ON while GPIO21 is LOW (LED wired from 3.3V through the pin, or an active-low module).
// false: ON while GPIO21 is HIGH (NPN transistor or MOSFET switching the lights to ground).
constexpr bool LED_ACTIVE_LOW = true;
constexpr uint8_t LED_ON_LEVEL = LED_ACTIVE_LOW ? LOW : HIGH;
constexpr uint8_t LED_OFF_LEVEL = LED_ACTIVE_LOW ? HIGH : LOW;

// ================= FEATURES =================

constexpr bool REAL_PUMP_ENABLED = true;
constexpr bool LED_AUTOMATION_ENABLED = true;
constexpr bool ALLOW_RELAY_TEST = true;

// Do not bypass tank calibration.
constexpr bool REQUIRE_LEVEL_CALIBRATION = true;

// ================= RELAY =================

constexpr uint8_t RELAY_ON = LOW;
constexpr uint8_t RELAY_OFF = HIGH;

// ================= SOIL =================

constexpr int SOIL_DRY = 2830;
constexpr int SOIL_WET = 1010;
constexpr int SOIL_MIN = 500;
constexpr int SOIL_MAX = 3800;

constexpr float DRY_THRESHOLD = 30.0f;
constexpr float TARGET_MOISTURE = 75.0f;

constexpr uint8_t DRY_CONFIRM = 5;

// ================= IRRIGATION =================

constexpr uint8_t MAX_CYCLES = 3;
constexpr uint8_t MAX_SESSIONS = 2;

// 1500 milliseconds = 1.5 seconds.
constexpr uint32_t WATER_TIME = 1500UL;
constexpr uint32_t MANUAL_WATER_TIME = WATER_TIME;

// Two minutes between pulses.
constexpr uint32_t SOAK_TIME = 120000UL;

// Rest before adaptive continuation / after a restart: the 2-minute soak (the old one-hour wait was removed at the owner's request).
// BENCH_TEST_MODE shortens the one-hour rest to 20 seconds so the relay can be exercised on the bench WITH THE PUMP DISCONNECTED.
// It must stay false in any build that drives a real pump.
constexpr bool BENCH_TEST_MODE = false;
constexpr uint32_t ADAPTIVE_WAIT = BENCH_TEST_MODE ? 20000UL : SOAK_TIME;

// Fifteen minutes after target reached.
constexpr uint32_t SUCCESS_COOLDOWN = 900000UL;

constexpr float MIN_MOISTURE_GAIN = 3.0f;

// ================= PUMP BUDGET =================

constexpr uint32_t MAX_DAILY_PUMP_TIME = 120000UL;
constexpr uint32_t BUDGET_PERIOD = 86400000UL;

// ================= WATER LEVEL =================

constexpr int DEFAULT_LEVEL_EMPTY = 0;
constexpr int DEFAULT_LEVEL_FULL = 2500;
constexpr int MIN_LEVEL_SPAN = 150;

constexpr float MIN_WATER_LEVEL = 20.0f;
constexpr float WATER_RECOVERY_LEVEL = 25.0f;

// ================= LIGHT =================

constexpr uint8_t LED_COUNT = 5;
constexpr float LIGHT_ON_LUX = 4.0f;
constexpr float LIGHT_OFF_LUX = 8.0f;

// ================= TIMING =================

constexpr uint32_t SOIL_INTERVAL = 1000UL;
constexpr uint32_t LEVEL_INTERVAL = 500UL;
constexpr uint32_t DHT_INTERVAL = 2500UL;
constexpr uint32_t LIGHT_INTERVAL = 2000UL;
constexpr uint32_t PH_INTERVAL = 2000UL;

constexpr uint32_t DS_INTERVAL = 2000UL;
constexpr uint32_t DS_CONVERSION = 800UL;
constexpr uint32_t DS_RETRY = 10000UL;

constexpr uint32_t OLED_INTERVAL = 500UL;
constexpr uint32_t PAGE_INTERVAL = 4000UL;

constexpr uint32_t SERIAL_INTERVAL = 1000UL;
constexpr uint32_t TELEMETRY_INTERVAL = 100UL;

constexpr uint32_t SENSOR_MAX_AGE = 3000UL;

// ================= PH =================

// PH module Po --- 10K ---+--- GPIO7
//                         |
//                        10K
//                         |
//                        GND
//
// Never connect 5V directly to ESP32 GPIO.

constexpr float PH_MIN_MV = 20.0f;
constexpr float PH_MAX_MV = 2800.0f;
constexpr float PH_MAX_NOISE_MV = 25.0f;
constexpr float PH_MIN_SPAN_MV = 15.0f;
constexpr float PH_MIN_POINT_DISTANCE = 0.50f;

constexpr uint8_t PH_MAX_POINTS = 6;

constexpr bool PH_ALLOW_NOISY_CAL = true;
constexpr bool PH_REJECT_NOISY_LIVE = true;

constexpr uint32_t PH_SIGNATURE = 0x53495134UL;

// ================= HARDWARE =================

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
DHT dht(DHT_PIN, DHT22);

OneWire oneWire(DS_PIN);
DallasTemperature ds(&oneWire);

BH1750 bh1750;
Preferences preferences;

// ================= STATES =================

enum IrrigationState {
  MONITORING,
  WATERING,
  SOAKING,
  ADAPTIVE_WAITING,
  COOLDOWN,
  LOW_WATER,
  MANUAL_ON,
  MANUAL_OFF,
  RELAY_TEST,
  DAILY_LIMIT,
  LOCKOUT
};

IrrigationState state = MANUAL_OFF;

// ================= FLAGS =================

bool storageOK = false;
bool oledOK = false;
bool lightOK = false;
bool dhtOK = false;
bool dsOK = false;
bool soilOK = false;
bool levelOK = false;

bool levelCalibrated = false;
bool levelEmptyCaptured = false;
bool waterBlocked = true;

bool relayOn = false;
bool ledsOn = false;

bool autoEnabled = true;
bool emergencyStopped = false;
bool persistentFault = false;
bool recentPump = false;

bool episodeActive = false;
bool sessionActive = false;

// Independent rest protection.
bool restActive = false;
uint32_t restStarted = 0;
uint32_t restDuration = 0;

// ================= SENSOR VALUES =================

float soilMoisture = NAN;
float airTemperature = NAN;
float airHumidity = NAN;
float waterTemperature = NAN;
float waterLevelPercent = NAN;
float lightLux = NAN;

int soilADC = 0;
int levelADC = 0;

int levelEmptyADC = DEFAULT_LEVEL_EMPTY;
int levelFullADC = DEFAULT_LEVEL_FULL;
int pendingEmptyADC = 0;

// ================= IRRIGATION DATA =================

uint8_t cycles = 0;
uint8_t sessionNumber = 0;
uint8_t dryCount = 0;

float episodeStartMoisture = NAN;
float sessionStartMoisture = NAN;
float pulseStartMoisture = NAN;

float lastPulseGain = NAN;
float sessionGain = NAN;
float episodeGain = NAN;

uint32_t stateStarted = 0;
uint32_t pumpStarted = 0;
uint32_t currentPumpDuration = 0;

uint32_t pumpBudgetUsed = 0;
uint32_t budgetStarted = 0;

String faultReason = "NONE";
String lastManualResult = "NONE";

// ================= SENSOR TIMERS =================

uint32_t lastSoil = 0;
uint32_t lastLevel = 0;
uint32_t lastSoilSample = 0;
uint32_t lastLevelSample = 0;

uint32_t lastDHT = 0;
uint32_t lastLight = 0;
uint32_t lastPH = 0;

uint32_t lastDSCycle = 0;
uint32_t lastDSRetry = 0;
uint32_t dsRequestedAt = 0;

uint32_t lastOLED = 0;
uint32_t lastPage = 0;
uint32_t lastSerial = 0;
uint32_t lastTelemetry = 0;

uint8_t page = 0;
uint8_t dsErrors = 0;
bool dsPending = false;

String serialLine;
bool serialOverflow = false;

// ================= PH STORAGE =================

struct PHPoint {
  float ph;
  float mv;
};

struct PHStorage {
  uint32_t signature;
  uint8_t count;
  PHPoint points[PH_MAX_POINTS];
};

PHStorage phStore = {};

float phMilliVolts = NAN;
float phNoiseMV = NAN;
float phValue = NAN;

bool phSignalOK = false;
bool phOK = false;
bool phHighNoise = false;

const char* phStatus = "NOT_CALIBRATED";

// ================= NETWORK =================

struct Telemetry {
  float soil;
  float airTemp;
  float airHum;
  float waterTemp;
  float waterLevel;
  float light;
  float ph;

  int pump;
  int leds;
  int cycles;

  bool soilValid, airValid, waterTempValid, waterLevelValid, lightValid, phValid;
  bool emergencyStop, fault;
  char phState[32];
  char irrigationState[64];
};

struct ManualCommand {
  uint32_t receivedAt;
};

// Remote commands (cloud -> device). The network task only validates and queues them; the main loop is the only
// code that may touch the pump, and it does so through the same protected paths as the serial commands.
struct RemoteRequest {
  char id[37];
  uint8_t kind;
  uint32_t receivedAt;
};

struct RemoteAck {
  char id[37];
  uint8_t status;
  char reason[28];
};

QueueHandle_t remoteQueue = nullptr;
QueueHandle_t remoteAckQueue = nullptr;
std::atomic<bool> remoteEnabled(false);   // saved in flash; OFF until someone enables it at the device
char pendingPulseId[37] = {0};

QueueHandle_t telemetryQueue = nullptr;
QueueHandle_t manualQueue = nullptr;

std::atomic<bool> wifiOnline(false);
std::atomic<bool> blynkOnline(false);
std::atomic<bool> remoteEmergency(false);

std::atomic<bool> resetManualButton(false);
std::atomic<bool> resetEmergencyButton(false);

// ================= PROTOTYPES =================

bool phStoreValid(const PHStorage& s);
bool checkPHCalibrationQuality(const PHStorage& s);
bool savePHCalibration(const PHStorage& s);

void changeState(IrrigationState next);
void enterLockout(const char* reason);

bool startPump(
  IrrigationState mode,
  uint32_t duration,
  bool manualOverride = false
);

void updateTelemetry();
void servicePumpSafety();

// ==================================================
// UTILITIES
// ==================================================

bool elapsed(
  uint32_t now,
  uint32_t start,
  uint32_t interval
) {
  return (uint32_t)(now - start) >= interval;
}

float validValue(float value) {
  return isfinite(value) ? value : -1.0f;
}

const char* stateName() {
  switch (state) {

    case MONITORING: return "MONITOR";
    case WATERING: return "WATERING";
    case SOAKING: return "SOAKING";

    case ADAPTIVE_WAITING:
      return "ADAPTIVE_WAIT";

    case COOLDOWN: return "COOLDOWN";
    case LOW_WATER: return "LOW_WATER";

    case MANUAL_ON: return "MANUAL_ON";
    case MANUAL_OFF: return "MANUAL_OFF";

    case RELAY_TEST: return "TEST";
    case DAILY_LIMIT: return "DAILY_LIMIT";
    case LOCKOUT: return "LOCKOUT";
  }

  return "UNKNOWN";
}

void changeState(IrrigationState next) {
  state = next;
  stateStarted = millis();

  Serial.print("STATE: ");
  Serial.println(stateName());
}

// ==================================================
// OUTPUT CONTROL
// ==================================================

void stopRelay() {
  digitalWrite(RELAY_PIN, RELAY_OFF);
  relayOn = false;
}

void setLEDs(bool requested) {
  // The grow lights are independent of the pump: an emergency stop protects the pump and does not switch them off.
  bool allowed =
    requested &&
    LED_AUTOMATION_ENABLED;

  digitalWrite(
    LED_PIN,
    allowed ? LED_ON_LEVEL : LED_OFF_LEVEL
  );

  ledsOn = allowed;
}

// ==================================================
// STORAGE HELPERS
// ==================================================

bool saveAutoMode() {
  return storageOK &&
    preferences.putBool(
      "auto12",
      autoEnabled
    ) > 0;
}

bool saveRecentPump(bool value) {
  if (!storageOK) return false;

  if (recentPump == value) {
    return true;
  }

  if (
    preferences.putBool(
      "recentPump12",
      value
    ) == 0
  ) {
    return false;
  }

  recentPump = value;
  return true;
}

void clearManualQueue() {
  if (manualQueue) {
    xQueueReset(manualQueue);
  }
}

// ==================================================
// REST PROTECTION
// ==================================================

void startRest(uint32_t duration) {
  uint32_t now = millis();

  if (restActive) {
    uint32_t used = now - restStarted;

    uint32_t remaining =
      used >= restDuration
        ? 0
        : restDuration - used;

    if (remaining > duration) {
      duration = remaining;
    }
  }

  restStarted = now;
  restDuration = duration;
  restActive = duration > 0;
}

uint32_t restRemaining() {
  if (!restActive) return 0;

  uint32_t used = millis() - restStarted;

  return used >= restDuration
    ? 0
    : restDuration - used;
}

// ==================================================
// EPISODE DATA
// ==================================================

void resetEpisode() {
  episodeActive = false;
  sessionActive = false;

  cycles = 0;
  sessionNumber = 0;
  dryCount = 0;

  episodeStartMoisture = NAN;
  sessionStartMoisture = NAN;
  pulseStartMoisture = NAN;

  lastPulseGain = NAN;
  sessionGain = NAN;
  episodeGain = NAN;
}

// ==================================================
// PERSISTENT LOCKOUT
// ==================================================

void enterLockout(const char* reason) {
  stopRelay();
  clearManualQueue();

  autoEnabled = false;
  persistentFault = true;

  episodeActive = false;
  sessionActive = false;
  dryCount = 0;

  faultReason = reason;
  lastManualResult = "NONE";

  if (recentPump) {
    startRest(ADAPTIVE_WAIT);
  }

  if (storageOK) {
    bool a =
      preferences.putBool(
        "fault121",
        true
      ) > 0;

    bool b = saveAutoMode();

    preferences.putString(
      "reason13",
      faultReason
    );

    if (!a || !b) {
      storageOK = false;
      faultReason = "STORAGE_ERROR";
    }
  }

  changeState(LOCKOUT);

  Serial.print("LOCKOUT REASON: ");
  Serial.println(faultReason);
}

// ==================================================
// SOIL SENSOR
// ==================================================

void readSoil() {
  long sum = 0;

  analogRead(SOIL_PIN);

  for (int i = 0; i < 10; i++) {
    sum += analogRead(SOIL_PIN);
    delay(2);
  }

  soilADC = sum / 10;

  soilOK =
    soilADC >= SOIL_MIN &&
    soilADC <= SOIL_MAX;

  lastSoilSample = millis();

  soilMoisture = soilOK
    ? constrain(
        100.0f *
        (SOIL_DRY - soilADC) /
        float(SOIL_DRY - SOIL_WET),
        0.0f,
        100.0f
      )
    : NAN;
}

bool soilAvailable() {
  return soilOK &&
    isfinite(soilMoisture) &&
    !elapsed(
      millis(),
      lastSoilSample,
      SENSOR_MAX_AGE
    );
}

// ==================================================
// DHT22
// ==================================================

void readDHT() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();

  dhtOK =
    isfinite(h) &&
    isfinite(t) &&
    h >= 0 &&
    h <= 100 &&
    t >= -40 &&
    t <= 80;

  airHumidity = dhtOK ? h : NAN;
  airTemperature = dhtOK ? t : NAN;
}

// ==================================================
// WATER LEVEL
// ==================================================

void calculateWaterLevel() {
  int span = levelFullADC - levelEmptyADC;

  levelOK =
    levelADC >= 0 &&
    levelADC <= 4095 &&
    abs(span) >= MIN_LEVEL_SPAN;

  waterLevelPercent = levelOK
    ? constrain(
        100.0f *
        (levelADC - levelEmptyADC) /
        float(span),
        0.0f,
        100.0f
      )
    : NAN;
}

void readWaterLevel() {
  long sum = 0;

  analogRead(LEVEL_PIN);

  for (int i = 0; i < 10; i++) {
    sum += analogRead(LEVEL_PIN);
    delay(2);
  }

  levelADC = sum / 10;
  lastLevelSample = millis();

  calculateWaterLevel();

  bool calibrated =
    levelCalibrated ||
    !REQUIRE_LEVEL_CALIBRATION;

  if (
    !levelOK ||
    !calibrated ||
    levelEmptyCaptured ||
    !isfinite(waterLevelPercent) ||
    waterLevelPercent < MIN_WATER_LEVEL
  ) {
    waterBlocked = true;

  } else if (
    waterLevelPercent >= WATER_RECOVERY_LEVEL
  ) {
    waterBlocked = false;
  }
}

bool waterAvailable() {
  return
    levelOK &&
    !waterBlocked &&
    !levelEmptyCaptured &&
    isfinite(waterLevelPercent) &&
    waterLevelPercent >= MIN_WATER_LEVEL &&
    !elapsed(
      millis(),
      lastLevelSample,
      SENSOR_MAX_AGE
    ) &&
    (
      levelCalibrated ||
      !REQUIRE_LEVEL_CALIBRATION
    );
}

void loadLevelCalibration() {
  if (
    !storageOK ||
    !preferences.getBool("levelV2", false)
  ) {
    return;
  }

  int e = preferences.getInt(
    "emptyV2",
    DEFAULT_LEVEL_EMPTY
  );

  int f = preferences.getInt(
    "fullV2",
    DEFAULT_LEVEL_FULL
  );

  if (
    e >= 0 &&
    e <= 4095 &&
    f >= 0 &&
    f <= 4095 &&
    abs(f - e) >= MIN_LEVEL_SPAN
  ) {
    levelEmptyADC = e;
    levelFullADC = f;
    levelCalibrated = true;
  }
}

// ==================================================
// DETAILED SAFETY DIAGNOSTICS
// ==================================================

const char* pumpBlockReason() {

  if (!REAL_PUMP_ENABLED) {
    return "PUMP_DISABLED";
  }

  if (!storageOK) {
    return "STORAGE_ERROR";
  }

  if (
    emergencyStopped ||
    remoteEmergency.load()
  ) {
    return "EMERGENCY_STOP";
  }

  if (persistentFault || state == LOCKOUT) {
    return "RESET_REQUIRED";
  }

  if (levelEmptyCaptured) {
    return "FINISH_LEVEL_CALIBRATION";
  }

  if (
    REQUIRE_LEVEL_CALIBRATION &&
    !levelCalibrated
  ) {
    return "CALIBRATE_WATER_LEVEL";
  }

  if (!soilAvailable()) {
    return "SOIL_SENSOR_ERROR";
  }

  if (
    !levelOK ||
    elapsed(
      millis(),
      lastLevelSample,
      SENSOR_MAX_AGE
    )
  ) {
    return "LEVEL_SENSOR_ERROR";
  }

  if (!waterAvailable()) {
    return "LOW_WATER";
  }

  return "READY";
}

bool pumpAllowed() {
  return strcmp(
    pumpBlockReason(),
    "READY"
  ) == 0;
}

void printPumpDiagnostics() {
  Serial.println();
  Serial.println("====== PUMP DIAGNOSTICS ======");

  Serial.printf(
    "RELAY_GPIO=%d | ACTIVE_LOW=YES\n",
    RELAY_PIN
  );

  Serial.printf(
    "STORAGE=%s\n",
    storageOK ? "OK" : "ERROR"
  );

  Serial.printf(
    "SOIL=%.1f%% | VALID=%s\n",
    soilMoisture,
    soilAvailable() ? "YES" : "NO"
  );

  Serial.printf(
    "WATER_ESTIMATE=%.1f%%\n",
    waterLevelPercent
  );

  Serial.printf(
    "LEVEL_CAL=%s\n",
    levelCalibrated ? "YES" : "NO"
  );

  Serial.printf(
    "WATER_AVAILABLE=%s\n",
    waterAvailable() ? "YES" : "NO"
  );

  Serial.printf(
    "EMERGENCY=%s\n",
    emergencyStopped ? "YES" : "NO"
  );

  Serial.printf(
    "SAVED_FAULT=%s\n",
    persistentFault ? "YES" : "NO"
  );

  Serial.print("FAULT_REASON=");
  Serial.println(faultReason);

  Serial.printf(
    "STATE=%s\n",
    stateName()
  );

  Serial.printf(
    "AUTO=%s\n",
    autoEnabled ? "ON" : "OFF"
  );

  Serial.printf(
    "REST_REMAINING=%lu seconds\n",
    (unsigned long)(
      (restRemaining() + 999UL) / 1000UL
    )
  );

  Serial.printf(
    "PUMP_BUDGET=%.1f/120s\n",
    pumpBudgetUsed / 1000.0f
  );

  Serial.printf(
    "SAFETY_CHECK=%s\n",
    pumpBlockReason()
  );

  Serial.print("LAST_MANUAL_RESULT=");
  Serial.println(lastManualResult);

  Serial.println("==============================");
}

// ==================================================
// PAUSE IRRIGATION
// ==================================================

void pauseIrrigation() {

  bool interrupted =
    episodeActive ||
    sessionActive;

  stopRelay();
  clearManualQueue();

  autoEnabled = false;

  if (recentPump) {
    startRest(ADAPTIVE_WAIT);
  }

  // An interrupted automatic episode
  // must not restart its cycle count silently.
  if (interrupted) {
    enterLockout("IRRIGATION_INTERRUPTED");
    return;
  }

  resetEpisode();

  if (!saveAutoMode()) {
    enterLockout("STORAGE_ERROR");
    return;
  }

  if (!persistentFault && !emergencyStopped) {
    changeState(MANUAL_OFF);
  }
}

// ==================================================
// WATER CALIBRATION - EMPTY
// ==================================================

void captureEmptyLevel() {
  if (!storageOK || relayOn) {
    Serial.println("LEVEL CAL DENIED");
    return;
  }

  pauseIrrigation();

  if (
    !storageOK ||
    preferences.putBool(
      "levelV2",
      false
    ) == 0
  ) {
    enterLockout("LEVEL_SAVE_ERROR");
    return;
  }

  levelCalibrated = false;
  levelEmptyCaptured = true;
  waterBlocked = true;

  readWaterLevel();

  pendingEmptyADC = levelADC;

  Serial.printf(
    "EMPTY ADC = %d\n",
    pendingEmptyADC
  );

  Serial.println("EMPTY POINT CAPTURED");
  Serial.println("FILL TANK THEN SEND F");
}

// ==================================================
// WATER CALIBRATION - FULL
// ==================================================

void captureFullLevel() {
  if (
    !storageOK ||
    !levelEmptyCaptured ||
    relayOn
  ) {
    Serial.println("SEND E FIRST");
    return;
  }

  readWaterLevel();

  int full = levelADC;

  if (
    abs(full - pendingEmptyADC) <
    MIN_LEVEL_SPAN
  ) {
    Serial.println("LEVEL SPAN TOO SMALL");
    return;
  }

  bool saved =
    preferences.putBool(
      "levelV2", false
    ) > 0 &&
    preferences.putInt(
      "emptyV2", pendingEmptyADC
    ) > 0 &&
    preferences.putInt(
      "fullV2", full
    ) > 0 &&
    preferences.putBool(
      "levelV2", true
    ) > 0;

  if (!saved) {
    enterLockout("LEVEL_SAVE_ERROR");
    return;
  }

  levelEmptyADC = pendingEmptyADC;
  levelFullADC = full;

  levelCalibrated = true;
  levelEmptyCaptured = false;

  readWaterLevel();

  Serial.println("LEVEL CALIBRATION SAVED");

  Serial.printf(
    "EMPTY=%d FULL=%d\n",
    levelEmptyADC,
    levelFullADC
  );

  Serial.printf(
    "WATER LEVEL=%.1f%%\n",
    waterLevelPercent
  );

  Serial.println("SEND R IF LOCKED");
  Serial.println("SEND T TO TEST OR AUTO TO RESUME");
}

// ==================================================
// PH SAMPLING
// Original measurement algorithm preserved.
// ==================================================

float samplePHMilliVolts() {
  float values[25];

  analogReadMilliVolts(PH_PIN);
  delay(2);

  for (int i = 0; i < 25; i++) {
    values[i] =
      (float)analogReadMilliVolts(PH_PIN);

    delay(3);
  }

  for (int i = 1; i < 25; i++) {
    float x = values[i];
    int j = i - 1;

    while (j >= 0 && values[j] > x) {
      values[j + 1] = values[j];
      j--;
    }

    values[j + 1] = x;
  }

  float sum = 0;

  for (int i = 5; i < 20; i++) {
    sum += values[i];
  }

  phNoiseMV = values[19] - values[5];

  return sum / 15.0f;
}

// ==================================================
// PH CALIBRATION VALIDATION
// ==================================================

bool phStoreValid(const PHStorage& s) {

  if (
    s.signature != PH_SIGNATURE ||
    s.count > PH_MAX_POINTS
  ) {
    return false;
  }

  int direction = 0;

  for (int i = 0; i < s.count; i++) {

    if (
      !isfinite(s.points[i].ph) ||
      !isfinite(s.points[i].mv) ||
      s.points[i].ph < 0 ||
      s.points[i].ph > 14 ||
      s.points[i].mv < PH_MIN_MV ||
      s.points[i].mv > PH_MAX_MV
    ) {
      return false;
    }

    if (i > 0) {
      float dp =
        s.points[i].ph -
        s.points[i - 1].ph;

      float dv =
        s.points[i].mv -
        s.points[i - 1].mv;

      if (
        dp < PH_MIN_POINT_DISTANCE ||
        fabsf(dv) < PH_MIN_SPAN_MV
      ) {
        return false;
      }

      int d = dv > 0 ? 1 : -1;

      if (direction && direction != d) {
        return false;
      }

      direction = d;
    }
  }

  return true;
}

bool checkPHCalibrationQuality(
  const PHStorage& s
) {
  if (s.count < 3) return true;

  float minSlope = INFINITY;
  float maxSlope = 0;

  for (int i = 1; i < s.count; i++) {
    float dp =
      s.points[i].ph -
      s.points[i - 1].ph;

    float dv = fabsf(
      s.points[i].mv -
      s.points[i - 1].mv
    );

    if (dp <= 0) return false;

    float slope = dv / dp;

    minSlope = fminf(minSlope, slope);
    maxSlope = fmaxf(maxSlope, slope);
  }

  return
    isfinite(minSlope) &&
    minSlope > 0 &&
    maxSlope / minSlope <= 2.5f;
}

// ==================================================
// PH CALCULATION
// ==================================================

void calculatePH() {
  phOK = false;
  phValue = NAN;

  phSignalOK =
    isfinite(phMilliVolts) &&
    isfinite(phNoiseMV) &&
    phMilliVolts >= PH_MIN_MV &&
    phMilliVolts <= PH_MAX_MV;

  phHighNoise =
    isfinite(phNoiseMV) &&
    phNoiseMV > PH_MAX_NOISE_MV;

  if (!phSignalOK) {
    phStatus = "SIGNAL_ERROR";
    return;
  }

  if (phStore.count < 2) {
    phStatus = "NOT_CALIBRATED";
    return;
  }

  if (!phStoreValid(phStore)) {
    phStatus = "BAD_CALIBRATION";
    return;
  }

  if (!checkPHCalibrationQuality(phStore)) {
    phStatus = "CHECK_CAL_POINTS";
    return;
  }

  if (
    PH_REJECT_NOISY_LIVE &&
    phHighNoise
  ) {
    phStatus = "UNSTABLE";
    return;
  }

  float minMV = phStore.points[0].mv;
  float maxMV = minMV;

  for (int i = 1; i < phStore.count; i++) {
    minMV = fminf(minMV, phStore.points[i].mv);
    maxMV = fmaxf(maxMV, phStore.points[i].mv);
  }

  if (
    phMilliVolts < minMV - PH_MAX_NOISE_MV ||
    phMilliVolts > maxMV + PH_MAX_NOISE_MV
  ) {
    phStatus = "OUT_OF_CAL_RANGE";
    return;
  }

  float m = constrain(
    phMilliVolts,
    minMV,
    maxMV
  );

  for (
    int i = 0;
    i < (int)phStore.count - 1;
    i++
  ) {
    PHPoint a = phStore.points[i];
    PHPoint b = phStore.points[i + 1];

    float lo = fminf(a.mv, b.mv);
    float hi = fmaxf(a.mv, b.mv);

    if (m >= lo && m <= hi) {
      float span = b.mv - a.mv;

      if (fabsf(span) < PH_MIN_SPAN_MV) {
        phStatus = "BAD_CALIBRATION";
        return;
      }

      float result =
        a.ph +
        (m - a.mv) *
        (b.ph - a.ph) / span;

      if (
        isfinite(result) &&
        result >= 0 &&
        result <= 14
      ) {
        phValue = result;
        phOK = true;

        phStatus =
          phHighNoise
            ? "NOISY_ESTIMATE"
            : "OK";

        return;
      }
    }
  }

  phStatus = "BAD_CALIBRATION";
}

void readPH() {
  phMilliVolts = samplePHMilliVolts();
  calculatePH();
}

// ==================================================
// PH STORAGE
// Compatible with original phcal4 storage.
// ==================================================

void loadPHCalibration() {
  phStore = PHStorage{};
  phStore.signature = PH_SIGNATURE;

  if (!storageOK) return;

  PHStorage loaded = {};

  if (
    preferences.getBytesLength("phcal4") !=
    sizeof(PHStorage)
  ) {
    return;
  }

  if (
    preferences.getBytes(
      "phcal4",
      &loaded,
      sizeof(loaded)
    ) != sizeof(loaded)
  ) {
    return;
  }

  if (phStoreValid(loaded)) {
    phStore = loaded;
  } else {
    Serial.println("PH CALIBRATION INVALID");
  }
}

bool savePHCalibration(const PHStorage& s) {
  return storageOK &&
    preferences.putBytes(
      "phcal4",
      &s,
      sizeof(s)
    ) == sizeof(s);
}

void printPHPoints() {
  Serial.printf(
    "PH CALIBRATION POINTS: %d\n",
    phStore.count
  );

  for (int i = 0; i < phStore.count; i++) {
    Serial.printf(
      "%d: pH=%.2f ADC=%.2f mV\n",
      i + 1,
      phStore.points[i].ph,
      phStore.points[i].mv
    );
  }

  if (phStore.count < 2) {
    Serial.println(
      "NEED TWO VERIFIED BUFFER POINTS"
    );
  }

  if (!checkPHCalibrationQuality(phStore)) {
    Serial.println(
      "WARNING: INCONSISTENT PH SLOPES"
    );
  }
}

void clearPHCalibration() {
  if (!storageOK || relayOn) {
    Serial.println("PH CLEAR DENIED");
    return;
  }

  pauseIrrigation();

  PHStorage next = {};
  next.signature = PH_SIGNATURE;

  if (!savePHCalibration(next)) {
    Serial.println("PH CLEAR FAILED");
    return;
  }

  phStore = next;
  calculatePH();

  Serial.println("PH CALIBRATION CLEARED");
  Serial.println("SEND AUTO TO RESUME");
}

void addPHCalibration(float pH) {
  if (
    !storageOK ||
    relayOn ||
    !isfinite(pH) ||
    pH < 0 ||
    pH > 14
  ) {
    Serial.println("PH CALIBRATION DENIED");
    return;
  }

  pauseIrrigation();
  readPH();

  if (!phSignalOK) {
    Serial.println("INVALID PH SIGNAL");
    return;
  }

  if (phHighNoise) {
    Serial.println("WARNING: HIGH PH NOISE");

    if (!PH_ALLOW_NOISY_CAL) {
      return;
    }
  }

  PHStorage next = phStore;
  int replace = -1;

  for (int i = 0; i < next.count; i++) {

    float distance =
      fabsf(next.points[i].ph - pH);

    if (distance < 0.01f) {
      replace = i;
      break;
    }

    if (distance < PH_MIN_POINT_DISTANCE) {
      Serial.println("PH POINTS TOO CLOSE");
      return;
    }
  }

  if (replace >= 0) {
    next.points[replace].mv = phMilliVolts;

  } else {
    if (next.count >= PH_MAX_POINTS) {
      Serial.println("CAL STORAGE FULL");
      return;
    }

    next.points[next.count].ph = pH;
    next.points[next.count].mv = phMilliVolts;

    next.count++;
  }

  for (int i = 1; i < next.count; i++) {
    PHPoint t = next.points[i];
    int j = i - 1;

    while (
      j >= 0 &&
      next.points[j].ph > t.ph
    ) {
      next.points[j + 1] = next.points[j];
      j--;
    }

    next.points[j + 1] = t;
  }

  if (!phStoreValid(next)) {
    Serial.println(
      "CAL REJECTED: VOLTAGES TOO CLOSE "
      "OR NON-MONOTONIC"
    );

    return;
  }

  if (!savePHCalibration(next)) {
    Serial.println("PH SAVE FAILED");
    return;
  }

  phStore = next;
  calculatePH();

  Serial.printf(
    "CAL SAVED: pH=%.2f @ %.2f mV\n",
    pH,
    phMilliVolts
  );

  Serial.println(
    phHighNoise
      ? "CAL QUALITY: LOW"
      : "CAL QUALITY: NOISE CHECK PASSED"
  );

  printPHPoints();

  Serial.println("SEND AUTO TO RESUME");
}

// ==================================================
// DS18B20 WATER TEMPERATURE
// ==================================================

void initializeDS() {
  ds.begin();
  ds.setResolution(12);
  ds.setWaitForConversion(false);

  dsPending = false;
  dsOK = false;
  waterTemperature = NAN;

  Serial.printf(
    "DS18B20 DEVICES: %d\n",
    ds.getDeviceCount()
  );
}

void updateDS(uint32_t now) {
  if (ds.getDeviceCount() == 0) {

    dsOK = false;
    waterTemperature = NAN;
    dsPending = false;

    if (
      elapsed(now, lastDSRetry, DS_RETRY)
    ) {
      lastDSRetry = now;
      initializeDS();
    }

    return;
  }

  if (dsPending) {

    if (
      !elapsed(
        now,
        dsRequestedAt,
        DS_CONVERSION
      )
    ) {
      return;
    }

    float t = ds.getTempCByIndex(0);

    dsPending = false;

    dsOK =
      isfinite(t) &&
      t != DEVICE_DISCONNECTED_C &&
      t >= -55 &&
      t <= 125 &&
      fabsf(t - 85.0f) > 0.01f;

    waterTemperature = dsOK ? t : NAN;

    if (dsOK) {
      dsErrors = 0;

    } else if (++dsErrors >= 3) {
      dsErrors = 0;
      initializeDS();
    }

    return;
  }

  if (elapsed(now, lastDSCycle, DS_INTERVAL)) {
    ds.requestTemperatures();

    dsRequestedAt = millis();
    lastDSCycle = now;
    dsPending = true;
  }
}

// ==================================================
// I2C / OLED / BH1750
// ==================================================

bool i2cFound(uint8_t address) {
  Wire.beginTransmission(address);
  return Wire.endTransmission() == 0;
}

void initializeI2C() {
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);
  Wire.setTimeOut(50);

  uint8_t address =
    i2cFound(0x3C) ? 0x3C :
    (i2cFound(0x3D) ? 0x3D : 0);

  if (address) {
    oledOK = oled.begin(
      SSD1306_SWITCHCAPVCC,
      address,
      true,
      false
    );
  }

  address =
    i2cFound(0x23) ? 0x23 :
    (i2cFound(0x5C) ? 0x5C : 0);

  if (address) {
    lightOK = bh1750.begin(
      BH1750::CONTINUOUS_HIGH_RES_MODE,
      address,
      &Wire
    );
  }

  Serial.println(
    oledOK ? "OLED READY" : "OLED ERROR"
  );

  Serial.println(
    lightOK ? "BH1750 READY" : "BH1750 ERROR"
  );
}

// ==================================================
// LIGHT AUTOMATION
// ==================================================

void readLight() {
  static uint32_t lastRetry = 0;
  static uint8_t failures = 0;

  if (!lightOK) {
    lightLux = NAN;
    setLEDs(false);

    // A loose wire or a power dip at start-up must not disable the sensor until the next reboot: look for it again.
    if (elapsed(millis(), lastRetry, 10000UL)) {
      lastRetry = millis();

      uint8_t address =
        i2cFound(0x23) ? 0x23 :
        (i2cFound(0x5C) ? 0x5C : 0);

      if (
        address &&
        bh1750.begin(
          BH1750::CONTINUOUS_HIGH_RES_MODE,
          address,
          &Wire
        )
      ) {
        lightOK = true;
        failures = 0;
        Serial.println("BH1750 RECOVERED");
      }
    }

    return;
  }

  float value = bh1750.readLightLevel();

  if (!isfinite(value) || value < 0) {
    lightLux = NAN;
    setLEDs(false);

    if (++failures >= 3) {
      lightOK = false;   // three bad reads in a row: re-detect the sensor
      failures = 0;
      Serial.println("BH1750 LOST");
    }

    return;
  }

  failures = 0;
  lightLux = value;

  if (!LED_AUTOMATION_ENABLED) {
    setLEDs(false);
    return;
  }

  if (!ledsOn && value < LIGHT_ON_LUX) {
    setLEDs(true);

  } else if (
    ledsOn &&
    value >= LIGHT_OFF_LUX
  ) {
    setLEDs(false);
  }
}

// ==================================================
// LOAD PERSISTENT SAFETY
// ==================================================

void loadSafetyData() {

  if (!storageOK) return;

  autoEnabled =
    preferences.getBool("auto12", true);

  remoteEnabled.store(preferences.getBool("rmt14", false));

  emergencyStopped =
    preferences.getBool("estop12", false);

  persistentFault =
    preferences.getBool("fault121", false);

  recentPump =
    preferences.getBool("recentPump12", false);

  faultReason =
    preferences.getString(
      "reason13",
      "SAVED_SAFETY_FAULT"
    );

  pumpBudgetUsed =
    preferences.getUInt("budget12", 0);

  if (
    pumpBudgetUsed > MAX_DAILY_PUMP_TIME
  ) {
    pumpBudgetUsed = MAX_DAILY_PUMP_TIME;
  }

  // Legacy V11 migration.
  // Run only once and preserve previous protection.

  if (
    !preferences.getBool("migrated13", false)
  ) {
    int oldCycles =
      preferences.getInt("cycles", 0);

    if (oldCycles != 0) {

      if (oldCycles > 0 && oldCycles <= 3) {

        uint32_t estimate =
          (uint32_t)oldCycles * 5000UL;

        if (estimate > pumpBudgetUsed) {

          if (
            preferences.putUInt(
              "budget12",
              estimate
            ) == 0
          ) {
            enterLockout("STORAGE_ERROR");
            return;
          }

          pumpBudgetUsed = estimate;
        }
      }

      enterLockout("LEGACY_COUNTER_CHECK");

      if (!storageOK) return;
    }

    if (
      preferences.putBool(
        "migrated13",
        true
      ) == 0
    ) {
      enterLockout("STORAGE_ERROR");
    }
  }
}

// ==================================================
// PUMP BUDGET
// ==================================================

void updatePumpBudget(uint32_t now) {
  if (
    !storageOK ||
    relayOn ||
    episodeActive ||
    !elapsed(
      now,
      budgetStarted,
      BUDGET_PERIOD
    )
  ) {
    return;
  }

  if (
    preferences.putUInt(
      "budget12",
      0
    ) == 0
  ) {
    enterLockout("BUDGET_SAVE_ERROR");
    return;
  }

  pumpBudgetUsed = 0;
  budgetStarted = now;

  Serial.println("PUMP BUDGET RENEWED");
}

bool reservePumpTime(uint32_t duration) {
  if (
    !storageOK ||
    duration == 0 ||
    duration > MAX_DAILY_PUMP_TIME ||
    pumpBudgetUsed >
      MAX_DAILY_PUMP_TIME - duration
  ) {
    return false;
  }

  uint32_t next =
    pumpBudgetUsed + duration;

  if (
    preferences.putUInt(
      "budget12",
      next
    ) == 0
  ) {
    enterLockout("BUDGET_SAVE_ERROR");
    return false;
  }

  pumpBudgetUsed = next;
  return true;
}

// ==================================================
// CENTRAL PUMP START
// ==================================================

bool startPump(
  IrrigationState mode,
  uint32_t duration,
  bool manualOverride
) {

  // A deliberate manual pulse (button on the page or PUMP ON) skips the rest timer and the
  // wet-soil check. It still obeys every hard protection: emergency stop, faults, tank level,
  // sensor validity, the 1.5 s pulse length and the daily pump budget.
  if (
    !pumpAllowed() ||
    relayOn ||
    duration == 0 ||
    duration > WATER_TIME ||
    (!manualOverride && restRemaining() > 0)
  ) {
    Serial.print("PUMP START DENIED: ");
    Serial.println(pumpBlockReason());

    return false;
  }

  if (!manualOverride && soilMoisture >= TARGET_MOISTURE) {
    Serial.println("PUMP DENIED: SOIL WET");
    return false;
  }

  if (!reservePumpTime(duration)) {

    if (state != LOCKOUT) {

      if (episodeActive) {
        enterLockout("BUDGET_DURING_SESSION");

      } else {
        changeState(DAILY_LIMIT);
      }
    }

    return false;
  }

  // Persist marker before energizing relay.

  if (!saveRecentPump(true)) {
    enterLockout("STORAGE_ERROR");
    return false;
  }

  if (!pumpAllowed()) {
    enterLockout("PUMP_SAFETY_CHANGED");
    return false;
  }

  currentPumpDuration = duration;

  changeState(mode);

  pumpStarted = millis();

  digitalWrite(RELAY_PIN, RELAY_ON);

  relayOn = true;

  Serial.printf(
    "PUMP ON: %lu ms\n",
    (unsigned long)duration
  );

  updateTelemetry();

  return true;
}

// ==================================================
// COMPLETE IRRIGATION EPISODE
// ==================================================

void finishSuccessfulEpisode() {
  stopRelay();

  episodeGain =
    soilMoisture - episodeStartMoisture;

  episodeActive = false;
  sessionActive = false;
  dryCount = 0;

  startRest(SUCCESS_COOLDOWN);
  changeState(COOLDOWN);

  Serial.printf(
    "TARGET REACHED: %.1f%%\n",
    soilMoisture
  );

  Serial.printf(
    "TOTAL GAIN: %.2f pp\n",
    episodeGain
  );

  Serial.printf(
    "SESSIONS USED: %d/%d\n",
    sessionNumber,
    MAX_SESSIONS
  );
}

// ==================================================
// AUTOMATIC PULSE
// ==================================================

void startAutomaticPulse() {

  if (
    !autoEnabled ||
    !episodeActive ||
    !sessionActive
  ) {
    return;
  }

  if (cycles >= MAX_CYCLES) {
    enterLockout("CYCLE_LIMIT_ERROR");
    return;
  }

  if (soilMoisture >= TARGET_MOISTURE) {
    finishSuccessfulEpisode();
    return;
  }

  pulseStartMoisture = soilMoisture;

  if (startPump(WATERING, WATER_TIME)) {

    cycles++;

    Serial.printf(
      "SESSION %d/%d | CYCLE %d/%d\n",
      sessionNumber,
      MAX_SESSIONS,
      cycles,
      MAX_CYCLES
    );

    updateTelemetry();

  } else if (state != LOCKOUT) {

    enterLockout("AUTO_PUMP_START_FAILED");
  }
}

// ==================================================
// START SESSION
// ==================================================

void beginSession() {

  if (
    !autoEnabled ||
    !episodeActive ||
    !pumpAllowed() ||
    restRemaining() > 0
  ) {
    enterLockout("SESSION_START_DENIED");
    return;
  }

  if (sessionNumber >= MAX_SESSIONS) {
    enterLockout("SESSION_LIMIT");
    return;
  }

  sessionNumber++;
  cycles = 0;

  sessionActive = true;
  sessionStartMoisture = soilMoisture;
  sessionGain = 0;

  Serial.printf(
    "SESSION %d/%d STARTED\n",
    sessionNumber,
    MAX_SESSIONS
  );

  startAutomaticPulse();
}

// ==================================================
// START DROUGHT EPISODE
// ==================================================

void beginEpisode() {
  resetEpisode();

  episodeActive = true;
  episodeStartMoisture = soilMoisture;
  episodeGain = 0;

  Serial.printf(
    "NEW EPISODE: %.1f%%\n",
    soilMoisture
  );

  beginSession();
}

// ==================================================
// ADAPTIVE EVALUATION
// ==================================================

void evaluateSession() {

  if (!soilAvailable()) {
    enterLockout("SOIL_SENSOR_ERROR");
    return;
  }

  lastPulseGain =
    soilMoisture - pulseStartMoisture;

  sessionGain =
    soilMoisture - sessionStartMoisture;

  episodeGain =
    soilMoisture - episodeStartMoisture;

  Serial.printf(
    "PULSE GAIN=%.2f pp | SESSION GAIN=%.2f pp\n",
    lastPulseGain,
    sessionGain
  );

  if (soilMoisture >= TARGET_MOISTURE) {
    finishSuccessfulEpisode();
    return;
  }

  if (cycles < MAX_CYCLES) {
    startAutomaticPulse();
    return;
  }

  sessionActive = false;

  if (
    !isfinite(sessionGain) ||
    sessionGain < MIN_MOISTURE_GAIN
  ) {
    enterLockout("NO_MOISTURE_RESPONSE");
    return;
  }

  if (sessionNumber >= MAX_SESSIONS) {
    enterLockout("TARGET_NOT_REACHED");
    return;
  }

  // Good response.
  // Allow one additional session after one hour.

  startRest(ADAPTIVE_WAIT);

  changeState(ADAPTIVE_WAITING);

  Serial.println("GOOD MOISTURE RESPONSE");
  Serial.println("WAIT 2 MINUTES");
}

// ==================================================
// EMERGENCY STOP
// ==================================================

void emergencyStop() {
  stopRelay();
  clearManualQueue();

  emergencyStopped = true;
  autoEnabled = false;

  if (
    storageOK &&
    preferences.putBool(
      "estop12",
      true
    ) == 0
  ) {
    Serial.println("ESTOP SAVE ERROR");
  }

  enterLockout("EMERGENCY_STOP");

  Serial.println("EMERGENCY STOP ACTIVE");
  Serial.println("CHECK SYSTEM AND SEND R");
}

// ==================================================
// PUMP SAFETY TIMER
// ==================================================

void servicePumpSafety() {

  if (remoteEmergency.exchange(false)) {
    emergencyStop();
    return;
  }

  if (!relayOn) return;

  if (
    emergencyStopped ||
    persistentFault ||
    !storageOK
  ) {
    enterLockout("PUMP_SAFETY_STOP");
    return;
  }

  if (!soilAvailable()) {
    enterLockout("SOIL_SENSOR_ERROR");
    return;
  }

  if (!waterAvailable()) {
    enterLockout(
      "LOW_WATER_DURING_IRRIGATION"
    );

    return;
  }

  bool timeFinished =
    elapsed(
      millis(),
      pumpStarted,
      currentPumpDuration
    );

  bool targetReached =
    soilMoisture >= TARGET_MOISTURE;

  if (!timeFinished && !targetReached) {
    return;
  }

  IrrigationState previous = state;

  stopRelay();

  Serial.println("PUMP OFF");

  startRest(SOAK_TIME);

  if (previous == WATERING) {
    changeState(SOAKING);

  } else if (
    previous == MANUAL_ON ||
    previous == RELAY_TEST
  ) {
    lastManualResult = "MANUAL_PULSE_FINISHED";

    changeState(COOLDOWN);

  } else {
    enterLockout("PUMP_STATE_ERROR");
  }

  updateTelemetry();
}

// ==================================================
// REST COMPLETION
// ==================================================

void updateRestProtection() {

  if (
    restActive &&
    restRemaining() == 0
  ) {
    restActive = false;

    // Do not erase recent-pump marker while
    // an unfinished automatic episode exists.

    if (
      !episodeActive &&
      !persistentFault &&
      !emergencyStopped &&
      !relayOn
    ) {
      if (!saveRecentPump(false)) {
        enterLockout("STORAGE_ERROR");
      }
    }
  }
}

// ==================================================
// MAIN ADAPTIVE STATE MACHINE
// ==================================================

// ==================================================
// AUTOMATIC RECOVERY AFTER A POWER INTERRUPTION
// ==================================================
// A reset in the middle of a pulse (supply dip) locks the system. At the owner's request the
// device now clears that one kind of fault by itself and resumes automatic mode, so nobody has to
// type R and AUTO. It never clears an emergency stop, a storage error or any other fault, and it
// gives up after 3 recoveries in a row (the count is stored, so a reset loop cannot repeat forever;
// it returns to zero after 30 minutes of stable running). The pump still obeys its pulse length,
// 2-minute rest, tank minimum and daily budget.

void resetSystem();
void enableAutoMode();

constexpr uint8_t AUTO_RECOVERY_MAX = 3;
constexpr uint32_t AUTO_RECOVERY_STABLE_MS = 1800000UL;
bool autoResumePending = false;

void serviceAutoRecovery() {
  static uint32_t lastTry = 0;
  uint32_t now = millis();

  if (!storageOK) return;

  // Stable for a while: forget earlier recoveries.
  if (now > AUTO_RECOVERY_STABLE_MS && !persistentFault) {
    if (preferences.getUChar("autorec", 0) != 0) {
      preferences.putUChar("autorec", 0);
    }
  }

  if (now - lastTry < 5000UL) return;
  lastTry = now;

  if (
    emergencyStopped ||
    remoteEmergency.load() ||
    relayOn
  ) {
    return;
  }

  if (
    persistentFault &&
    now > 20000UL &&
    (
      faultReason == "POWER_RECOVERY_CHECK" ||
      faultReason == "IRRIGATION_INTERRUPTED"
    )
  ) {
    uint8_t used = preferences.getUChar("autorec", 0);

    if (used >= AUTO_RECOVERY_MAX) {
      return;  // repeated resets: leave it for a person
    }

    preferences.putUChar("autorec", used + 1);

    Serial.println("AUTO-RECOVERY: clearing the power-interruption fault");
    resetSystem();

    if (!persistentFault) {
      autoResumePending = true;
    }

    return;
  }

  if (
    autoResumePending &&
    !persistentFault &&
    !autoEnabled
  ) {
    enableAutoMode();
  }

  if (autoEnabled) {
    autoResumePending = false;
  }
}

void updateIrrigation() {

  servicePumpSafety();

  updatePumpBudget(millis());

  updateRestProtection();

  serviceAutoRecovery();

  if (
    persistentFault ||
    emergencyStopped ||
    state == LOCKOUT
  ) {
    stopRelay();
    return;
  }

  if (relayOn) return;

  // No automatic watering while paused.
  // Manual watering remains subject to all safety checks.

  if (
    state == MANUAL_OFF &&
    !autoEnabled
  ) {
    return;
  }

  if (!soilAvailable()) {
    if (autoEnabled || episodeActive) {
      enterLockout("SOIL_SENSOR_ERROR");
    }

    return;
  }

  if (
    episodeActive &&
    !waterAvailable()
  ) {
    enterLockout(
      "LOW_WATER_DURING_SESSION"
    );

    return;
  }

  // Absorption phase.

  if (state == SOAKING) {

    if (
      restRemaining() > 0 ||
      !elapsed(
        millis(),
        stateStarted,
        SOAK_TIME
      )
    ) {
      return;
    }

    if (!episodeActive || !sessionActive) {
      enterLockout("SESSION_STATE_ERROR");
      return;
    }

    evaluateSession();
    return;
  }

  // Adaptive continuation.

  if (state == ADAPTIVE_WAITING) {

    if (
      restRemaining() > 0 ||
      !elapsed(
        millis(),
        stateStarted,
        ADAPTIVE_WAIT
      )
    ) {
      return;
    }

    if (!episodeActive) {
      enterLockout("ADAPTIVE_STATE_ERROR");
      return;
    }

    if (soilMoisture >= TARGET_MOISTURE) {
      finishSuccessfulEpisode();
      return;
    }

    float retainedGain =
      soilMoisture - episodeStartMoisture;

    if (
      !isfinite(retainedGain) ||
      retainedGain < MIN_MOISTURE_GAIN
    ) {
      enterLockout("MOISTURE_GAIN_LOST");
      return;
    }

    if (sessionNumber >= MAX_SESSIONS) {
      enterLockout("SESSION_LIMIT");
      return;
    }

    Serial.println(
      "ADAPTIVE CONTINUATION APPROVED"
    );

    beginSession();
    return;
  }

  // General cooldown, including manual watering.

  if (state == COOLDOWN) {

    if (restRemaining() > 0) return;

    if (!saveRecentPump(false)) {
      enterLockout("STORAGE_ERROR");
      return;
    }

    resetEpisode();

    lastManualResult = "NONE";

    changeState(
      autoEnabled ? MONITORING : MANUAL_OFF
    );

    return;
  }

  if (!autoEnabled) {

    if (state != MANUAL_OFF) {
      changeState(MANUAL_OFF);
    }

    return;
  }

  // Wait for tank refill or calibration.

  if (!waterAvailable()) {

    dryCount = 0;

    if (state != LOW_WATER) {
      changeState(LOW_WATER);
    }

    return;
  }

  if (state == LOW_WATER) {

    startRest(
      recentPump ? ADAPTIVE_WAIT : SOAK_TIME
    );

    changeState(COOLDOWN);
    return;
  }

  // Daily budget protection.

  if (
    pumpBudgetUsed >
    MAX_DAILY_PUMP_TIME - WATER_TIME
  ) {
    dryCount = 0;

    if (state != DAILY_LIMIT) {
      changeState(DAILY_LIMIT);
    }

    return;
  }

  if (state == DAILY_LIMIT) {

    startRest(SOAK_TIME);
    changeState(COOLDOWN);

    return;
  }

  // Independent rest guard.

  if (restRemaining() > 0 || recentPump) {
    dryCount = 0;

    if (recentPump && !restActive) {
      startRest(ADAPTIVE_WAIT);
    }

    changeState(COOLDOWN);
    return;
  }

  // Continuous monitoring.

  if (
    state == MONITORING &&
    REAL_PUMP_ENABLED
  ) {
    if (soilMoisture < DRY_THRESHOLD) {

      if (dryCount < DRY_CONFIRM) {
        dryCount++;
      }

    } else {
      dryCount = 0;
    }

    if (dryCount >= DRY_CONFIRM) {
      beginEpisode();
    }
  }
}

// ==================================================
// MANUAL PUMP DIAGNOSTICS
// ==================================================

void denyManual(const char* reason) {
  lastManualResult =
    String("MANUAL_DENIED_") + reason;

  Serial.print("MANUAL PUMP DENIED: ");
  Serial.println(reason);

  printPumpDiagnostics();

  updateTelemetry();
}

// ==================================================
// MANUAL PUMP
//
// V19 / PUMP ON / T
// One protected timed pulse.
// ==================================================

void startManualPump(bool testMode) {

  // Refresh relevant sensors before testing.

  if (relayOn) {
    denyManual("PUMP_BUSY");
    return;
  }

  readSoil();
  readWaterLevel();

  const char* reason = pumpBlockReason();

  if (strcmp(reason, "READY") != 0) {
    denyManual(reason);
    return;
  }

  if (
    episodeActive ||
    sessionActive
  ) {
    denyManual("ACTIVE_SESSION");
    return;
  }

  // Manual pulses ignore the rest timer, the recent-pump marker and the wet-soil check.

  if (
    state != MONITORING &&
    state != MANUAL_OFF &&
    state != COOLDOWN
  ) {
    denyManual("SYSTEM_BUSY");
    return;
  }

  if (
    pumpBudgetUsed >
    MAX_DAILY_PUMP_TIME - MANUAL_WATER_TIME
  ) {
    denyManual("DAILY_LIMIT");
    return;
  }

  clearManualQueue();

  dryCount = 0;

  lastManualResult = "MANUAL_ACCEPTED";

  if (
    startPump(
      testMode ? RELAY_TEST : MANUAL_ON,
      MANUAL_WATER_TIME,
      true
    )
  ) {
    Serial.println("MANUAL PUMP ACCEPTED");

  } else {
    denyManual("START_FAILED");
  }
}

// ==================================================
// RESET SAFETY AND CYCLES
//
// R does not energize the relay.
// R does not erase pH or tank calibration.
// R does not erase the pump budget.
//
// Tank calibration is not required to reset,
// but is still mandatory before pumping.
// ==================================================

void resetSystem() {

  if (
    relayOn ||
    !storageOK ||
    remoteEmergency.load()
  ) {
    Serial.println(
      "RESET DENIED: PUMP BUSY OR STORAGE ERROR"
    );

    return;
  }

  stopRelay();
  clearManualQueue();

  autoEnabled = false;

  if (!saveAutoMode()) {
    enterLockout("STORAGE_ERROR");
    return;
  }

  bool saved =
    preferences.putInt(
      "cycles", 0
    ) > 0 &&
    preferences.putBool(
      "estop12", false
    ) > 0 &&
    preferences.putBool(
      "fault121", false
    ) > 0;

  if (!saved) {
    enterLockout("RESET_SAVE_ERROR");
    return;
  }

  emergencyStopped = false;
  persistentFault = false;

  faultReason = "NONE";
  lastManualResult = "NONE";

  preferences.putString(
    "reason13",
    "NONE"
  );

  resetEpisode();

  // Preserve protection from a previous pulse.

  if (recentPump) {
    startRest(ADAPTIVE_WAIT);
  }

  changeState(MANUAL_OFF);

  readSoil();
  readWaterLevel();

  Serial.println("RESET COMPLETE");
  Serial.println("CYCLES = 0/3");
  Serial.println("SESSIONS = 0/2");

  if (!levelCalibrated) {
    Serial.println(
      "PUMP BLOCKED: CALIBRATE WATER LEVEL"
    );

    Serial.println(
      "EMPTY TANK -> E | FULL TANK -> F"
    );

  } else if (!waterAvailable()) {

    Serial.println(
      "PUMP BLOCKED: REFILL OR CHECK TANK"
    );

  } else if (!soilAvailable()) {

    Serial.println(
      "PUMP BLOCKED: CHECK SOIL SENSOR"
    );

  } else if (restRemaining() > 0) {

    Serial.printf(
      "PUMP BLOCKED UNTIL REST COMPLETE: %lu s\n",
      (unsigned long)(
        (restRemaining() + 999UL) / 1000UL
      )
    );

  } else {

    Serial.println("MANUAL PUMP READY");
  }

  Serial.println("SEND AUTO TO RESUME");

  printPumpDiagnostics();
  updateTelemetry();
}

// ==================================================
// ENABLE AUTOMATIC IRRIGATION
// ==================================================

void enableAutoMode() {

  if (
    !storageOK ||
    persistentFault ||
    emergencyStopped ||
    remoteEmergency.load() ||
    relayOn ||
    levelEmptyCaptured
  ) {
    Serial.println(
      "AUTO DENIED: CHECK SAFETY / SEND R"
    );

    return;
  }

  if (autoEnabled) {
    Serial.println("AUTO ALREADY ENABLED");
    return;
  }

  readSoil();
  readWaterLevel();

  if (!soilAvailable()) {
    Serial.println(
      "AUTO DENIED: SOIL SENSOR ERROR"
    );

    return;
  }

  autoEnabled = true;
  dryCount = 0;

  if (!saveAutoMode()) {
    enterLockout("STORAGE_ERROR");
    return;
  }

  if (recentPump && !restActive) {
    startRest(ADAPTIVE_WAIT);
  }

  if (restRemaining() > 0) {

    changeState(COOLDOWN);

  } else if (!waterAvailable()) {

    changeState(LOW_WATER);

  } else {

    changeState(MONITORING);
  }

  Serial.println("AUTO MODE ENABLED");
  Serial.println(
    "IRRIGATION STARTS WHEN ALL SAFETY CONDITIONS PASS"
  );
}

// ==================================================
// BLYNK STATE DISPLAY - EXISTING V13
// ==================================================

String displayState() {

  if (emergencyStopped) {
    return "EMERGENCY_STOP";
  }

  if (persistentFault || state == LOCKOUT) {
    return faultReason;
  }

  if (!storageOK) {
    return "STORAGE_ERROR";
  }

  if (levelEmptyCaptured) {
    return "FINISH_LEVEL_CALIBRATION";
  }

  if (
    REQUIRE_LEVEL_CALIBRATION &&
    !levelCalibrated
  ) {
    return "CALIBRATE_WATER_LEVEL";
  }

  if (!soilAvailable()) {
    return "SOIL_SENSOR_ERROR";
  }

  if (!waterAvailable() && !relayOn) {
    return "LOW_WATER";
  }

  if (
    state == MONITORING ||
    state == MANUAL_OFF
  ) {
    if (
      lastManualResult.startsWith(
        "MANUAL_DENIED_"
      )
    ) {
      return lastManualResult;
    }
  }

  return stateName();
}

// ==================================================
// BLYNK CALLBACKS
//
// ONLY V19 + V20
// No extra Virtual Pins.
// ==================================================

void setRemoteEnabled(bool enabled) {
  remoteEnabled.store(enabled);

  if (
    storageOK &&
    preferences.putBool("rmt14", enabled) == 0
  ) {
    Serial.println("REMOTE FLAG SAVE ERROR");
  }

  Serial.println(
    enabled
      ? "REMOTE CONTROL ENABLED"
      : "REMOTE CONTROL DISABLED"
  );
}

void queueRemoteAck(
  const char* id,
  uint8_t status,
  const char* reason
) {
  if (!remoteAckQueue) return;

  RemoteAck ack = {};
  strncpy(ack.id, id, sizeof(ack.id) - 1);
  ack.status = status;

  if (reason) {
    strncpy(ack.reason, reason, sizeof(ack.reason) - 1);
  }

  // Never wait: the safety loop must not block on the network.
  xQueueSend(remoteAckQueue, &ack, 0);
}

// Reports how a remotely started pulse ended.
void finishRemotePulse() {
  if (!pendingPulseId[0] || relayOn) return;

  if (lastManualResult == "MANUAL_PULSE_FINISHED") {
    queueRemoteAck(pendingPulseId, remote::ACK_COMPLETED, nullptr);

  } else {
    queueRemoteAck(pendingPulseId, remote::ACK_REJECTED, "STOPPED");
  }

  pendingPulseId[0] = 0;
}

void executeRemote(const RemoteRequest& request) {

  // Stop and emergency stop only ever reduce risk, so they are
  // honored even when remote pulses are disabled.

  if (request.kind == remote::EMERGENCY) {
    emergencyStop();
    finishRemotePulse();
    queueRemoteAck(request.id, remote::ACK_COMPLETED, nullptr);
    return;
  }

  if (request.kind == remote::STOP) {
    pauseIrrigation();
    Serial.println("PUMP OFF (REMOTE)");
    finishRemotePulse();
    queueRemoteAck(request.id, remote::ACK_COMPLETED, nullptr);
    return;
  }

  if (request.kind != remote::PULSE) {
    queueRemoteAck(request.id, remote::ACK_REJECTED, "INVALID_TARGET");
    return;
  }

  if (!remoteEnabled.load()) {
    queueRemoteAck(request.id, remote::ACK_REJECTED, "REMOTE_DISABLED");
    return;
  }

  // A pulse that waited too long must never start late.
  if (elapsed(millis(), request.receivedAt, remote::MAX_QUEUE_AGE_MS)) {
    queueRemoteAck(request.id, remote::ACK_REJECTED, "EXPIRED");
    return;
  }

  if (relayOn || pendingPulseId[0]) {
    queueRemoteAck(request.id, remote::ACK_REJECTED, "PUMP_BUSY");
    return;
  }

  // Same protected path as the local PUMP ON command: tank level, soil moisture,
  // rest and daily limits, faults and emergency stop all apply. The pulse length is
  // the firmware's own fixed value; the cloud cannot choose it.
  startManualPump(false);

  if (lastManualResult == "MANUAL_ACCEPTED" && relayOn) {
    strncpy(pendingPulseId, request.id, sizeof(pendingPulseId) - 1);
    queueRemoteAck(request.id, remote::ACK_EXECUTING, nullptr);

  } else {
    queueRemoteAck(
      request.id,
      remote::ACK_REJECTED,
      remote::reasonFromManualResult(lastManualResult.c_str())
    );
  }
}

void handleRemoteCommands() {

  servicePumpSafety();

  finishRemotePulse();

  if (!remoteQueue) return;

  RemoteRequest request;

  while (xQueueReceive(remoteQueue, &request, 0) == pdPASS) {
    executeRemote(request);
  }
}

// ==================================================
// SERIAL HELP
// ==================================================

void printHelp() {
  Serial.println();
  Serial.println("===== SIQAYA V14.0 development =====");

  Serial.println("R = RESET FAULT / CYCLES");
  Serial.println("AUTO = ENABLE AUTOMATIC IRRIGATION");

  Serial.println("PUMP ON = MANUAL PULSE");
  Serial.println("PUMP OFF = STOP / PAUSE");
  Serial.println("REMOTE ON / OFF = ALLOW REMOTE PULSES");

  Serial.println("1 = MANUAL PULSE");
  Serial.println("0 = STOP / PAUSE");

  Serial.println("T = PROTECTED PUMP TEST");
  Serial.println("S = EMERGENCY STOP");

  Serial.println("E = EMPTY TANK CALIBRATION");
  Serial.println("F = FULL TANK CALIBRATION");

  Serial.println("CAL 6.8");
  Serial.println("CAL LIST");
  Serial.println("CAL CLEAR");

  Serial.println("CHECK = PUMP DIAGNOSTICS");
  Serial.println("STATUS = SYSTEM STATUS");
  Serial.println("NET = NETWORK STATUS");
  Serial.println("HELP = COMMAND LIST");

  Serial.println("========================");
}

// ==================================================
// ADAPTIVE STATUS
// ==================================================

void printAdaptiveStatus() {

  printPumpDiagnostics();

  Serial.printf(
    "SESSION=%d/%d | CYCLES=%d/%d\n",
    sessionNumber,
    MAX_SESSIONS,
    cycles,
    MAX_CYCLES
  );

  Serial.printf(
    "PULSE_GAIN=%.2f pp\n",
    lastPulseGain
  );

  Serial.printf(
    "SESSION_GAIN=%.2f pp\n",
    sessionGain
  );

  Serial.printf(
    "TOTAL_GAIN=%.2f pp\n",
    episodeGain
  );

  Serial.printf(
    "PUMP_TIME=%lu ms\n",
    (unsigned long)WATER_TIME
  );
}

// ==================================================
// SERIAL COMMAND PROCESSOR
// ==================================================

void processCommand(String line) {

  line.trim();
  line.toUpperCase();

  if (!line.length()) return;

  // Emergency always accepted.

  if (line == "S") {
    emergencyStop();
    return;
  }

  // Turning remote control off is always accepted.
  if (line == "REMOTE OFF") {
    setRemoteEnabled(false);
    return;
  }

  if (
    line == "PUMP OFF" ||
    line == "OFF" ||
    line == "0"
  ) {
    pauseIrrigation();
    Serial.println("PUMP OFF");
    return;
  }

  // Avoid long commands while the pump is running.

  if (relayOn) {
    Serial.println("COMMAND DENIED: PUMP BUSY");
    return;
  }

  if (line == "REMOTE ON") {
    setRemoteEnabled(true);
    return;
  }

  if (line == "REMOTE") {
    Serial.println(
      remoteEnabled.load()
        ? "REMOTE CONTROL: ENABLED"
        : "REMOTE CONTROL: DISABLED"
    );
    return;
  }

  if (line == "R" || line == "RESET") {
    resetSystem();
    return;
  }

  if (line == "AUTO") {
    enableAutoMode();
    return;
  }

  if (
    line == "PUMP ON" ||
    line == "ON" ||
    line == "1"
  ) {
    startManualPump(false);
    return;
  }

  if (line == "T") {

    if (ALLOW_RELAY_TEST) {
      startManualPump(true);

    } else {
      Serial.println("RELAY TEST DISABLED");
    }

    return;
  }

  if (line == "E") {
    captureEmptyLevel();
    return;
  }

  if (line == "F") {
    captureFullLevel();
    return;
  }

  if (line == "CAL LIST") {
    printPHPoints();
    return;
  }

  if (line == "CAL CLEAR") {
    clearPHCalibration();
    return;
  }

  if (line.startsWith("CAL ")) {

    String arg = line.substring(4);
    arg.trim();

    const char* start = arg.c_str();
    char* end = nullptr;

    float value = strtof(start, &end);

    if (
      end == start ||
      *end != '\0' ||
      !isfinite(value)
    ) {
      Serial.println("INVALID PH VALUE");
      return;
    }

    addPHCalibration(value);
    return;
  }

  if (line == "CHECK") {
    printPumpDiagnostics();
    return;
  }

  if (line == "STATUS") {
    printAdaptiveStatus();
    return;
  }

  if (line == "NET") {

    Serial.printf(
      "WIFI=%s | BLYNK=%s\n",
      wifiOnline.load() ? "ONLINE" : "OFFLINE",
      blynkOnline.load() ? "ONLINE" : "OFFLINE"
    );

    Serial.printf(
      "REMOTE CONTROL=%s\n",
      remoteEnabled.load() ? "ENABLED" : "DISABLED"
    );

    return;
  }

  if (line == "HELP") {
    printHelp();
    return;
  }

  Serial.println("UNKNOWN COMMAND - SEND HELP");
}

// ==================================================
// SERIAL INPUT
// ==================================================

void handleSerial() {

  int budget = 64;

  while (
    Serial.available() &&
    budget-- > 0
  ) {

    char c = (char)Serial.read();

    if (c == '\r' || c == '\n') {

      if (serialOverflow) {
        serialLine = "";
        serialOverflow = false;

        Serial.println("COMMAND TOO LONG");

      } else if (serialLine.length()) {

        processCommand(serialLine);
        serialLine = "";
      }

    } else if (
      c >= 32 &&
      c <= 126
    ) {

      if (!serialOverflow) {

        if (serialLine.length() < 64) {
          serialLine += c;

        } else {
          serialOverflow = true;
          serialLine = "";
        }
      }
    }

    servicePumpSafety();
  }
}

// ==================================================
// TELEMETRY SNAPSHOT
// ==================================================

void updateTelemetry() {

  if (!telemetryQueue) return;

  Telemetry data = {};

  data.soil = validValue(soilMoisture);
  data.airTemp = validValue(airTemperature);
  data.airHum = validValue(airHumidity);
  data.waterTemp = validValue(waterTemperature);

  data.waterLevel =
    levelCalibrated ||
    !REQUIRE_LEVEL_CALIBRATION
      ? validValue(waterLevelPercent)
      : -1.0f;

  data.light = validValue(lightLux);
  data.ph = validValue(phValue);

  data.soilValid = soilOK && isfinite(soilMoisture);
  data.airValid = dhtOK && isfinite(airTemperature) && isfinite(airHumidity);
  data.waterTempValid = dsOK && isfinite(waterTemperature);
  data.waterLevelValid = levelOK && (levelCalibrated || !REQUIRE_LEVEL_CALIBRATION) && isfinite(waterLevelPercent);
  data.lightValid = lightOK && isfinite(lightLux);
  data.phValid = phOK && isfinite(phValue);
  data.emergencyStop = emergencyStopped;
  data.fault = persistentFault;
  data.pump = relayOn ? 1 : 0;
  data.leds = ledsOn ? 1 : 0;
  data.cycles = cycles;

  snprintf(
    data.phState,
    sizeof(data.phState),
    "%s",
    phStatus
  );

  String status = displayState();

  snprintf(
    data.irrigationState,
    sizeof(data.irrigationState),
    "%s",
    status.c_str()
  );

  xQueueOverwrite(
    telemetryQueue,
    &data
  );
}

// ==================================================
// BLYNK VIRTUAL PINS
//
// V0  Soil Moisture
// V1  Air Temperature
// V2  Air Humidity
// V3  Water Temperature
// V4  Water Level
// V5  Ambient Light
// V6  pH
// V7  pH Status
//
// V10 Pump Status
// V11 LEDs Status
// V12 Irrigation Cycles
// V13 Irrigation State
// V17 WiFi Status
//
// V19 Manual Pump
// V20 Emergency Stop
//
// TOTAL: 15 DATASTREAMS
// ==================================================

#include "native_network.h"

void initializeNetwork() {

  telemetryQueue = xQueueCreate(
    1,
    sizeof(Telemetry)
  );

  manualQueue = xQueueCreate(
    1,
    sizeof(ManualCommand)
  );

  remoteQueue = xQueueCreate(
    4,
    sizeof(RemoteRequest)
  );

  remoteAckQueue = xQueueCreate(
    8,
    sizeof(RemoteAck)
  );

  if (!telemetryQueue || !manualQueue || !remoteQueue || !remoteAckQueue) {

    if (remoteQueue) {
      vQueueDelete(remoteQueue);
      remoteQueue = nullptr;
    }

    if (remoteAckQueue) {
      vQueueDelete(remoteAckQueue);
      remoteAckQueue = nullptr;
    }

    if (telemetryQueue) {
      vQueueDelete(telemetryQueue);
      telemetryQueue = nullptr;
    }

    if (manualQueue) {
      vQueueDelete(manualQueue);
      manualQueue = nullptr;
    }

    Serial.println("NETWORK MEMORY ERROR");
    return;
  }

  updateTelemetry();

  BaseType_t result = xTaskCreate(
    networkTask,
    "SIQAYA_NETWORK",
    8192,
    nullptr,
    1,
    nullptr
  );

  if (result != pdPASS) {

    vQueueDelete(telemetryQueue);
    vQueueDelete(manualQueue);
    vQueueDelete(remoteQueue);
    vQueueDelete(remoteAckQueue);

    telemetryQueue = nullptr;
    manualQueue = nullptr;
    remoteQueue = nullptr;
    remoteAckQueue = nullptr;

    Serial.println("NETWORK TASK ERROR");

  } else {

    Serial.println("NETWORK TASK READY");
  }
}

// ==================================================
// OLED UTILITIES
// ==================================================

void oledValue(
  float value,
  int decimals,
  const char* unit
) {

  if (isfinite(value)) {
    oled.print(value, decimals);
    oled.print(unit);

  } else {
    oled.print("N/A");
  }
}

void drawHeader(const char* title) {

  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.print(title);

  oled.drawLine(
    0, 11, 127, 11,
    SSD1306_WHITE
  );
}

// ==================================================
// OLED - EIGHT PAGES
// ==================================================

void updateOLED() {

  if (!oledOK) return;

  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextWrap(false);
  oled.setTextSize(1);

  switch (page) {

    // ---------- SOIL ----------

    case 0:

      drawHeader("SIQAYA | SOIL");

      oled.setTextSize(2);
      oled.setCursor(0, 16);

      oledValue(soilMoisture, 1, "%");

      oled.setTextSize(1);
      oled.setCursor(0, 40);
      oled.print(stateName());

      oled.setCursor(0, 54);
      oled.print("Pump:");
      oled.print(relayOn ? "ON" : "OFF");

      oled.setCursor(95, 54);
      oled.print(cycles);
      oled.print("/3");

      break;

    // ---------- AIR ----------

    case 1:

      drawHeader("SIQAYA | AIR");

      oled.setCursor(0, 18);
      oled.print("Temperature:");

      oled.setTextSize(2);
      oled.setCursor(0, 30);

      oledValue(airTemperature, 1, " C");

      oled.setTextSize(1);
      oled.setCursor(0, 54);
      oled.print("Humidity: ");

      oledValue(airHumidity, 1, "%");

      break;

    // ---------- WATER ----------

    case 2:

      drawHeader("SIQAYA | WATER");

      oled.setCursor(0, 17);
      oled.print("Temp: ");
      oledValue(waterTemperature, 1, " C");

      oled.setCursor(0, 30);
      oled.print("Level: ");

      if (levelCalibrated) {
        oledValue(waterLevelPercent, 1, "%");

      } else {
        oled.print("N/A");
      }

      oled.setCursor(0, 43);
      oled.print("ADC: ");
      oled.print(levelADC);

      oled.setCursor(0, 56);

      oled.print(
        levelCalibrated
          ? (
              waterAvailable()
                ? "WATER AVAILABLE"
                : "WATER BLOCKED"
            )
          : "CAL REQUIRED"
      );

      break;

    // ---------- LIGHT ----------

    case 3:

      drawHeader("SIQAYA | LIGHT");

      oled.setTextSize(2);
      oled.setCursor(0, 25);

      oledValue(lightLux, 1, " lx");

      oled.setTextSize(1);
      oled.setCursor(0, 54);

      oled.print(LED_COUNT);
      oled.print(" LEDs: ");
      oled.print(ledsOn ? "ON" : "OFF");

      break;

    // ---------- PH ----------

    case 4:

      drawHeader("SIQAYA | PH");

      oled.setTextSize(2);
      oled.setCursor(0, 16);

      oledValue(phValue, 2, "");

      oled.setTextSize(1);
      oled.setCursor(0, 38);
      oled.print(phStatus);

      oled.setCursor(0, 54);
      oled.print("mV:");

      oledValue(phMilliVolts, 0, "");

      oled.print(" N:");

      oledValue(phNoiseMV, 0, "");

      break;

    // ---------- ADAPTIVE ----------

    case 5:

      drawHeader("SIQAYA | IRRIGATION");

      oled.setCursor(0, 17);
      oled.print("Session: ");
      oled.print(sessionNumber);
      oled.print("/2");

      oled.setCursor(0, 29);
      oled.print("Cycles: ");
      oled.print(cycles);
      oled.print("/3");

      oled.setCursor(0, 41);
      oled.print("Gain: ");
      oledValue(sessionGain, 1, " pp");

      oled.setCursor(0, 54);
      oled.print("Wait: ");

      oled.print(
        (restRemaining() + 999UL) / 1000UL
      );

      oled.print("s");

      break;

    // ---------- NETWORK ----------

    case 6:

      drawHeader("SIQAYA | NETWORK");

      oled.setCursor(0, 18);
      oled.print("WiFi: ");

      oled.print(
        wifiOnline.load()
          ? "ONLINE"
          : "OFFLINE"
      );

      oled.setCursor(0, 32);
      oled.print("Blynk: ");

      oled.print(
        blynkOnline.load()
          ? "ONLINE"
          : "OFFLINE"
      );

      oled.setCursor(0, 48);

      oled.print(
        autoEnabled
          ? "MODE: AUTO"
          : "MODE: PAUSED"
      );

      break;

    // ---------- SAFETY ----------

    default:

      drawHeader("SIQAYA | SAFETY");

      oled.setCursor(0, 17);
      oled.print("Budget: ");

      oled.print(
        pumpBudgetUsed / 1000.0f,
        1
      );

      oled.print("/120s");

      oled.setCursor(0, 34);

      oled.setTextWrap(true);

      oled.print(displayState());

      break;
  }

  oled.display();
}

// ==================================================
// SERIAL TELEMETRY
// ==================================================

void printStatus() {

  Serial.printf(
    "SOIL_ADC=%d | SOIL=%.1f%%",
    soilADC,
    soilMoisture
  );

  Serial.printf(
    " | AIR=%.1fC/%.1f%%",
    airTemperature,
    airHumidity
  );

  Serial.printf(
    " | WATER_TEMP=%.1fC",
    waterTemperature
  );

  Serial.printf(
    " | LEVEL_ADC=%d",
    levelADC
  );

  Serial.printf(
    " | WATER_LEVEL=%.1f%%",
    waterLevelPercent
  );

  Serial.printf(
    " | LEVEL_CAL=%s",
    levelCalibrated ? "YES" : "NO"
  );

  Serial.printf(
    " | LIGHT=%.1flx",
    lightLux
  );

  Serial.printf(
    " | LEDS=%s",
    ledsOn ? "ON" : "OFF"
  );

  Serial.printf(
    " | PH_MV=%.2f",
    phMilliVolts
  );

  Serial.printf(
    " | PH_NOISE=%.1f",
    phNoiseMV
  );

  Serial.printf(
    " | PH_CAL_POINTS=%d",
    phStore.count
  );

  Serial.printf(
    " | PH_STATUS=%s",
    phStatus
  );

  Serial.print(" | PH=");

  if (phOK) {
    Serial.print(phValue, 2);
  } else {
    Serial.print("N/A");
  }

  Serial.printf(
    " | STATE=%s",
    stateName()
  );

  Serial.printf(
    " | RELAY=%s",
    relayOn ? "ON" : "OFF"
  );

  Serial.printf(
    " | SESSION=%d/%d",
    sessionNumber,
    MAX_SESSIONS
  );

  Serial.printf(
    " | CYCLES=%d/%d",
    cycles,
    MAX_CYCLES
  );

  Serial.printf(
    " | GAIN=%.1fpp",
    sessionGain
  );

  Serial.printf(
    " | BUDGET=%.1f/120s",
    pumpBudgetUsed / 1000.0f
  );

  Serial.printf(
    " | WAIT=%lus",
    (unsigned long)(
      (restRemaining() + 999UL) / 1000UL
    )
  );

  Serial.printf(
    " | WIFI=%s",
    wifiOnline.load()
      ? "ONLINE"
      : "OFFLINE"
  );

  Serial.printf(
    " | BLYNK=%s",
    blynkOnline.load()
      ? "ONLINE"
      : "OFFLINE"
  );

  Serial.printf(
    " | AUTO=%s",
    autoEnabled ? "ON" : "OFF"
  );

  Serial.print(" | SAFETY=");
  Serial.print(pumpBlockReason());

  Serial.print(" | ALERT=");
  Serial.println(displayState());
}

// ==================================================
// SETUP
// ==================================================

void setup() {

  // Active-low relay OFF before initialization.

  digitalWrite(RELAY_PIN, RELAY_OFF);
  pinMode(RELAY_PIN, OUTPUT);

  stopRelay();

  digitalWrite(LED_PIN, LED_OFF_LEVEL);   // lights off before the pin becomes an output
  pinMode(LED_PIN, OUTPUT);

  setLEDs(false);

  Serial.begin(115200);
  serialLine.reserve(65);

  {
    // Why did the chip restart? BROWNOUT = the supply dipped; PANIC/WDT = a software fault.
    esp_reset_reason_t why = esp_reset_reason();
    const char* name =
      why == ESP_RST_POWERON ? "POWER_ON" :
      why == ESP_RST_BROWNOUT ? "BROWNOUT (supply dipped)" :
      why == ESP_RST_PANIC ? "PANIC (software crash)" :
      why == ESP_RST_INT_WDT ? "INTERRUPT_WATCHDOG" :
      why == ESP_RST_TASK_WDT ? "TASK_WATCHDOG" :
      why == ESP_RST_WDT ? "WATCHDOG" :
      why == ESP_RST_SW ? "SOFTWARE_RESTART" :
      why == ESP_RST_USB ? "USB_RESET" :
      why == ESP_RST_DEEPSLEEP ? "DEEP_SLEEP" : "OTHER";
    Serial.printf("\nRESET REASON: %s (%d)\n", name, (int)why);
  }

  analogReadResolution(12);

  pinMode(SOIL_PIN, INPUT);
  pinMode(LEVEL_PIN, INPUT);
  pinMode(PH_PIN, INPUT);

  analogSetPinAttenuation(
    PH_PIN,
    ADC_11db
  );

  // Preserve previous storage namespace.

  storageOK = preferences.begin(
    "siqaya-soil",
    false
  );

  loadSafetyData();

  loadLevelCalibration();
  loadPHCalibration();

  dht.begin();

  initializeDS();
  initializeI2C();

  readSoil();
  readWaterLevel();
  readPH();

  budgetStarted = millis();

  // ---------- STARTUP PROTECTION ----------

  if (!storageOK) {

    enterLockout("STORAGE_ERROR");

  } else if (emergencyStopped) {

    autoEnabled = false;
    persistentFault = true;

    faultReason = "EMERGENCY_STOP";

    changeState(LOCKOUT);

  } else if (persistentFault) {

    autoEnabled = false;

    if (faultReason == "NONE") {
      faultReason = "SAVED_SAFETY_FAULT";
    }

    changeState(LOCKOUT);

  } else if (recentPump) {

    enterLockout("POWER_RECOVERY_CHECK");

  } else if (!autoEnabled) {

    changeState(MANUAL_OFF);

  } else if (!soilAvailable()) {

    enterLockout("SOIL_SENSOR_ERROR");

  } else if (!waterAvailable()) {

    changeState(LOW_WATER);

  } else {

    changeState(MONITORING);
  }

  if (recentPump) {
    startRest(ADAPTIVE_WAIT);
  }

  // ---------- STARTUP REPORT ----------

  Serial.println();
  Serial.println("==============================");

  Serial.println("SIQAYA V14.0 development");
  Serial.println("PROFESSIONAL ADAPTIVE IRRIGATION");
  Serial.println("ESP32-S3 + BLYNK IoT");

  Serial.println("==============================");

  Serial.println("15 VIRTUAL PINS");
  Serial.println("V0-V7, V10-V13, V17, V19, V20");

  Serial.printf(
    "SOIL START: %.1f%%\n",
    DRY_THRESHOLD
  );

  Serial.printf(
    "SOIL TARGET: %.1f%%\n",
    TARGET_MOISTURE
  );

  Serial.printf(
    "PUMP TIME: %lu ms\n",
    (unsigned long)WATER_TIME
  );

  Serial.println("3 CYCLES / SESSION");
  Serial.println("2 SESSIONS / EPISODE");

  Serial.println("SOAK TIME: 120 SECONDS");
  Serial.println("ADAPTIVE WAIT: 60 MINUTES");

  Serial.println("TANK MINIMUM: 20%");
  Serial.println("TANK RECOVERY: 25%");

  Serial.println("PUMP BUDGET: 120 SECONDS");

  printPHPoints();
  printHelp();
  printPumpDiagnostics();

  uint32_t now = millis();

  lastSoil = now;
  lastLevel = now;

  lastDHT = now - DHT_INTERVAL;
  lastLight = now - LIGHT_INTERVAL;
  lastPH = now;

  lastDSCycle = now - DS_INTERVAL;
  lastDSRetry = now;

  lastOLED = now;
  lastPage = now;
  lastSerial = now;
  lastTelemetry = now;

  initializeNetwork();

  updateOLED();
  printStatus();
}

// ==================================================
// MAIN LOOP
// ==================================================

void loop() {

  // 1. Immediate local safety service.

  servicePumpSafety();

  // 2. Process local and remote control.

  handleRemoteCommands();
  handleSerial();

  servicePumpSafety();

  uint32_t now = millis();

  // 3. Fast water level sampling.

  if (
    elapsed(
      now,
      lastLevel,
      LEVEL_INTERVAL
    )
  ) {

    lastLevel = now;

    readWaterLevel();
    servicePumpSafety();
  }

  // 4. Soil sampling and adaptive irrigation.

  if (
    elapsed(
      millis(),
      lastSoil,
      SOIL_INTERVAL
    )
  ) {

    lastSoil = millis();

    readSoil();

    servicePumpSafety();

    updateIrrigation();
  }

  servicePumpSafety();

  // While the relay is active, defer slower
  // OLED, pH and temperature operations.

  if (relayOn) {

    if (
      elapsed(
        millis(),
        lastTelemetry,
        TELEMETRY_INTERVAL
      )
    ) {

      lastTelemetry = millis();

      updateTelemetry();
    }

    servicePumpSafety();

    delay(1);
    return;
  }

  // 5. Water temperature.

  updateDS(millis());

  servicePumpSafety();

  // 6. Air temperature and humidity.

  if (
    elapsed(
      millis(),
      lastDHT,
      DHT_INTERVAL
    )
  ) {

    lastDHT = millis();
    readDHT();
  }

  servicePumpSafety();

  // 7. Light and LED automation.

  if (
    elapsed(
      millis(),
      lastLight,
      LIGHT_INTERVAL
    )
  ) {

    lastLight = millis();
    readLight();
  }

  // 8. pH monitoring.

  if (
    elapsed(
      millis(),
      lastPH,
      PH_INTERVAL
    )
  ) {

    lastPH = millis();
    readPH();
  }

  servicePumpSafety();

  // 9. OLED rotation.

  if (
    elapsed(
      millis(),
      lastPage,
      PAGE_INTERVAL
    )
  ) {

    lastPage = millis();
    page = (page + 1) % 8;
  }

  if (
    elapsed(
      millis(),
      lastOLED,
      OLED_INTERVAL
    )
  ) {

    lastOLED = millis();
    updateOLED();
  }

  // 10. Cloud telemetry snapshot.

  if (
    elapsed(
      millis(),
      lastTelemetry,
      TELEMETRY_INTERVAL
    )
  ) {

    lastTelemetry = millis();
    updateTelemetry();
  }

  // 11. Serial diagnostics.

  if (
    elapsed(
      millis(),
      lastSerial,
      SERIAL_INTERVAL
    )
  ) {

    lastSerial = millis();
    printStatus();
  }

  // 12. Final safety service.

  servicePumpSafety();

  delay(1);
}

// ==================================================
// END OF SIQAYA V14.0 development
// ==================================================
