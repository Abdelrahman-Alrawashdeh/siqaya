#pragma once
#include <ArduinoJson.h>
#include <MQTT.h>
#include <WiFiClientSecure.h>
#include <esp_system.h>
#include <time.h>

static void addReading(JsonObject sensors, const char* name, float value, bool valid) {
  if (valid && isfinite(value)) sensors[name] = value;
  else sensors[name] = nullptr;
}

static char gBootId[17];
static remote::SeenIds gSeen;
static String gAckTopic;

static void rejectCommand(const char* id, const char* reason) {
  if (!remoteAckQueue) return;
  RemoteAck ack = {};
  strncpy(ack.id, id, sizeof(ack.id) - 1);
  ack.status = remote::ACK_REJECTED;
  strncpy(ack.reason, reason, sizeof(ack.reason) - 1);
  xQueueSend(remoteAckQueue, &ack, 0);
}

// Runs inside mqtt.loop() on the network task. It validates and queues; it never touches the pump.
static void onCommandMessage(String& topic, String& payload) {
  JsonDocument document;
  if (deserializeJson(document, payload) != DeserializationError::Ok) return;
  if ((document["protocol_version"] | 0) != 1) return;

  const char* id = document["id"] | "";
  const char* deviceId = document["device_id"] | "";
  const char* bootId = document["boot_id"] | "";
  const char* kindText = document["kind"] | "";
  const char* expires = document["expires_at"] | "";

  if (!remote::validUuid(id)) return;          // nothing safe to answer
  if (gSeen.seen(id)) return;                  // a redelivery of a command already handled
  gSeen.remember(id);

  remote::Kind kind;
  if (strcmp(deviceId, SIQAYA_DEVICE_ID) != 0 || !remote::kindFromText(kindText, kind)) {
    rejectCommand(id, "INVALID_TARGET");
    return;
  }
  // a command aimed at a previous boot of this device must not be executed by the next one
  if (strcmp(bootId, gBootId) != 0) {
    rejectCommand(id, "INVALID_TARGET");
    return;
  }
  if (remote::expired(remote::parseUtc(expires), static_cast<int64_t>(time(nullptr)))) {
    rejectCommand(id, "EXPIRED");
    return;
  }

  RemoteRequest request = {};
  strncpy(request.id, id, sizeof(request.id) - 1);
  request.kind = kind;
  request.receivedAt = millis();
  if (!remoteQueue || xQueueSend(remoteQueue, &request, 0) != pdPASS) rejectCommand(id, "SYSTEM_BUSY");
}

static void publishAcks(MQTTClient& mqtt) {
  RemoteAck ack;
  while (remoteAckQueue && xQueuePeek(remoteAckQueue, &ack, 0) == pdPASS) {
    JsonDocument document;
    document["protocol_version"] = 1;
    document["id"] = ack.id;
    document["device_id"] = SIQAYA_DEVICE_ID;
    document["boot_id"] = gBootId;
    document["status"] = ack.status == remote::ACK_EXECUTING ? "EXECUTING" : ack.status == remote::ACK_COMPLETED ? "COMPLETED" : "REJECTED";
    if (ack.reason[0]) document["reason"] = ack.reason;
    else document["reason"] = nullptr;
    String body;
    serializeJson(document, body);
    if (!mqtt.publish(gAckTopic, body, false, 1)) return;   // keep it queued and retry on the next pass
    xQueueReceive(remoteAckQueue, &ack, 0);
  }
}

void networkTask(void*) {
  WiFi.mode(WIFI_STA);
  // Signal is very strong at the bench (about -33 dBm): a lower transmit power cuts the current spikes that can dip a weak supply.
  WiFi.setTxPower(WIFI_POWER_11dBm);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  WiFiClientSecure tls;
  tls.setCACert(SIQAYA_MQTT_CA);
  MQTTClient mqtt(2048);
  mqtt.begin(SIQAYA_MQTT_HOST, 8883, tls);
  mqtt.setTimeout(1500);

  const String root = String("siqaya/v1/devices/") + SIQAYA_DEVICE_ID;
  const String availability = root + "/availability";
  const String telemetry = root + "/telemetry";
  mqtt.setWill(availability.c_str(), "offline", true, 1);
  snprintf(gBootId, sizeof(gBootId), "%08lx%08lx",
           static_cast<unsigned long>(esp_random()), static_cast<unsigned long>(esp_random()));
  const char* bootId = gBootId;
  const String commandTopic = root + "/demo-command";
  gAckTopic = root + "/demo-ack";
  mqtt.onMessage(onCommandMessage);

  uint32_t sequence = 0;
  uint32_t lastAttempt = millis() - 1000;
  uint32_t retry = 1000;
  uint32_t lastSend = 0;
  uint32_t lastDiagnostic = 0;
  uint32_t lastClockRetry = 0;
  bool clockStarted = false;
  for (;;) {
    const uint32_t tick = millis();
    const bool connected = WiFi.status() == WL_CONNECTED;
    wifiOnline.store(connected);
    if (!connected) {
      tls.stop();
    } else {
      if (!clockStarted) {
        configTime(0, 0, SIQAYA_NTP_HOST, "time.google.com", "time.cloudflare.com");
        clockStarted = true;
        lastClockRetry = tick;
      }
      if (clockStarted && time(nullptr) <= 1700000000 && elapsed(tick, lastClockRetry, 30000)) {
        lastClockRetry = tick;                         // ask again: the first request may have been lost
        // second and later attempts use server addresses directly, which works even when the router's DNS does not
        configTime(0, 0, "162.159.200.1", "216.239.35.0", "129.6.15.28");
        Serial.println("SIQAYA LINK: asking time servers by address (Cloudflare, Google, NIST)");
      }
      const bool clockSet = time(nullptr) > 1700000000;
      if (!clockSet && !mqtt.connected() && elapsed(tick, lastDiagnostic, 10000)) {
        lastDiagnostic = tick;
        Serial.printf("SIQAYA LINK: waiting for the clock (NTP, UDP port 123); gateway %s, DNS %s\n", WiFi.gatewayIP().toString().c_str(), WiFi.dnsIP().toString().c_str());
      }
      if (clockSet && !mqtt.connected() && elapsed(tick, lastAttempt, retry)) {
        lastAttempt = tick;
        if (mqtt.connect(SIQAYA_DEVICE_ID, SIQAYA_DEVICE_ID, SIQAYA_DEVICE_PASSWORD)) {
          retry = 1000;
          Serial.println("SIQAYA LINK: connected to the broker");
          mqtt.publish(availability, "online", true, 1);
          mqtt.subscribe(commandTopic, 1);
        } else {
          // lastError: 0 none, -1 TLS or network failure, -2 broker unreachable; returnCode 4/5 = bad or unauthorized login
          Serial.printf("SIQAYA LINK: connection failed (error %d, return code %d), retry in %lu s\n",
                        static_cast<int>(mqtt.lastError()), static_cast<int>(mqtt.returnCode()), static_cast<unsigned long>(retry / 1000));
          retry = min(retry * 2U, uint32_t(60000));
          // tell a network problem (port unreachable) from a TLS problem (port reachable, handshake refused)
          WiFiClient probe;
          const bool reachable = probe.connect(SIQAYA_MQTT_HOST, 8883, 3000);
          probe.stop();
          Serial.printf("SIQAYA LINK: broker %s:8883 is %s from this device (my address %s)\n", SIQAYA_MQTT_HOST,
                        reachable ? "REACHABLE, so the TLS handshake or login is failing" : "NOT reachable, so the network or firewall blocks it",
                        WiFi.localIP().toString().c_str());
        }
      }
      if (mqtt.connected()) {
        mqtt.loop();
        publishAcks(mqtt);
        if (elapsed(tick, lastSend, 5000)) {
          lastSend = tick;
          Telemetry data = {};
          if (xQueuePeek(telemetryQueue, &data, 0) == pdPASS) {
            JsonDocument document;
            document["protocol_version"] = 1;
            document["device_id"] = SIQAYA_DEVICE_ID;
            document["firmware_version"] = "14.1.0-dev";
            document["boot_id"] = bootId;
            document["sequence"] = sequence++;
            document["uptime_ms"] = esp_timer_get_time() / 1000;
            document["measured_at"] = nullptr;
            JsonObject sensors = document["sensors"].to<JsonObject>();
            addReading(sensors, "soil_moisture", data.soil, data.soilValid);
            addReading(sensors, "air_temperature", data.airTemp, data.airValid);
            addReading(sensors, "air_humidity", data.airHum, data.airValid);
            addReading(sensors, "water_temperature", data.waterTemp, data.waterTempValid);
            addReading(sensors, "water_level", data.waterLevel, data.waterLevelValid);
            addReading(sensors, "light_intensity", data.light, data.lightValid);
            addReading(sensors, "ph", data.ph, data.phValid);
            sensors["soil_valid"] = data.soilValid;
            sensors["air_valid"] = data.airValid;
            sensors["water_temperature_valid"] = data.waterTempValid;
            sensors["water_level_valid"] = data.waterLevelValid;
            sensors["light_valid"] = data.lightValid;
            sensors["ph_valid"] = data.phValid;
            sensors["ph_status"] = data.phState;
            document["irrigation"]["state"] = data.irrigationState;
            document["irrigation"]["pump_relay_command_active"] = data.pump != 0;
            document["irrigation"]["leds_active"] = data.leds != 0;
            document["irrigation"]["cycles"] = data.cycles;
            document["irrigation"]["emergency_stop"] = data.emergencyStop;
            document["irrigation"]["persistent_fault"] = data.fault;
            document["configuration"]["remote_commands"] = remoteEnabled.load();
            document["network"]["wifi_connected"] = true;
            document["network"]["rssi"] = WiFi.RSSI();
            String body;
            serializeJson(document, body);
            mqtt.publish(telemetry, body, false, 1);
          }
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}
