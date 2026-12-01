# SIQAYA Edge

The V13.1 directory contains the workspace's ESP32-S3 baseline, with Wi-Fi and Blynk credentials configured through a local header. The pasted V11.2 sketch is an older reference. V14.0 is based on the workspace's V13.1 sketch.

V14.0 development uses Arduino ESP32-S3 and publishes native TLS MQTT telemetry using the existing inter-task snapshot queue. It reuses V13.1 sensor sampling, relay timing, calibration, persistent safety state, OLED and serial controls. The native firmware variant currently has outbound telemetry and availability; remote commands, OTA and optional Blynk coexistence are pending.

## Compile without hardware

Use an ESP32 Arduino 3.x core. Install Adafruit GFX Library, Adafruit SSD1306, DHT sensor library, OneWire, DallasTemperature and BH1750. The V13.1 baseline additionally uses Blynk. The V14.0 variant uses ArduinoJson 7 and MQTT by Joel Gaehwiler.

Copy each sketch's `secrets.example.h` to its own `secrets.h`. The unfilled example is adequate for compile checks. To connect a V14 unit, use the broker's verified host, the CA certificate, an existing device-specific credential, Wi-Fi configuration and an accessible NTP server. Keep the local header out of source control.

```sh
arduino-cli compile --fqbn esp32:esp32:esp32s3 firmware/SIQAYA_V13_1
arduino-cli compile --fqbn esp32:esp32:esp32s3 firmware/SIQAYA_V14_0
```

Supervised hardware acceptance starts with pump power disconnected. Verify relay-off boot state, pump deadlines, the five-reading dry confirmation, soak and adaptive behavior, water interlocks, persisted emergency and fault states and pump budget. Verify local behavior through Wi-Fi and MQTT disconnections and reconnects. Then check OLED, serial controls, calibration and sensor invalid states before a supervised pump test.
