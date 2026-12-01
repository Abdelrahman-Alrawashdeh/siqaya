#pragma once
#define SIQAYA_WIFI_SSID ""
#define SIQAYA_WIFI_PASSWORD ""
#define SIQAYA_MQTT_HOST "mqtt.example.test"
#define SIQAYA_NTP_HOST "pool.ntp.org"
#define SIQAYA_DEVICE_ID "replace-with-broker-username"
#define SIQAYA_DEVICE_PASSWORD ""
static constexpr char SIQAYA_MQTT_CA[] = R"PEM(
-----BEGIN CERTIFICATE-----
REPLACE_WITH_TRUSTED_CA
-----END CERTIFICATE-----
)PEM";
