#pragma once
// Pure logic for remote commands: no Arduino dependencies, so it is unit-tested on a computer
// (firmware/tests/remote_commands_test.cpp). Nothing here touches the pump.
#include <stdint.h>
#include <stdio.h>
#include <string.h>

namespace remote {

enum Kind : uint8_t { PULSE = 1, STOP = 2, EMERGENCY = 3 };
enum AckStatus : uint8_t { ACK_EXECUTING = 0, ACK_COMPLETED = 1, ACK_REJECTED = 2 };

// A command older than this when it reaches the main loop is dropped instead of started.
constexpr uint32_t MAX_QUEUE_AGE_MS = 10000UL;

inline bool kindFromText(const char* text, Kind& out) {
  if (!text) return false;
  if (!strcmp(text, "manual_pulse")) { out = PULSE; return true; }
  if (!strcmp(text, "stop")) { out = STOP; return true; }
  if (!strcmp(text, "emergency_stop")) { out = EMERGENCY; return true; }
  return false;
}

// 8-4-4-4-12 hexadecimal digits. Identifiers are echoed back in acknowledgments, so they must be well formed.
inline bool validUuid(const char* text) {
  if (!text || strlen(text) != 36) return false;
  for (int i = 0; i < 36; i++) {
    const char c = text[i];
    const bool dash = (i == 8 || i == 13 || i == 18 || i == 23);
    if (dash) { if (c != '-') return false; continue; }
    const bool hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    if (!hex) return false;
  }
  return true;
}

// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
inline int64_t daysFromCivil(int64_t y, unsigned m, unsigned d) {
  y -= m <= 2;
  const int64_t era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + static_cast<int64_t>(doe) - 719468;
}

// "2026-11-25T01:02:03Z", with optional fractional seconds and a "+00:00" or "Z" suffix. UTC only. Returns 0 on failure.
inline int64_t parseUtc(const char* text) {
  if (!text) return 0;
  int y, mo, d, h, mi, s;
  int used = 0;
  if (sscanf(text, "%4d-%2d-%2dT%2d:%2d:%2d%n", &y, &mo, &d, &h, &mi, &s, &used) != 6) return 0;
  if (y < 2020 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || s < 0 || s > 60) return 0;
  const char* rest = text + used;
  if (*rest == '.') { rest++; while (*rest >= '0' && *rest <= '9') rest++; }
  // only UTC is accepted: a local offset would silently shift the expiry
  if (!(rest[0] == 'Z' || rest[0] == 'z' || !strcmp(rest, "+00:00") || !strcmp(rest, "-00:00") || rest[0] == '\0')) return 0;
  return daysFromCivil(y, static_cast<unsigned>(mo), static_cast<unsigned>(d)) * 86400LL + h * 3600LL + mi * 60LL + s;
}

inline bool expired(int64_t expiresAt, int64_t now) {
  return expiresAt <= 0 || now <= 0 || now >= expiresAt;
}

// Reasons the cloud understands. Anything else is reported as DEVICE_REFUSED so the protocol stays strict.
static const char* const REASONS[] = {
  "PUMP_DISABLED", "STORAGE_ERROR", "EMERGENCY_STOP", "RESET_REQUIRED", "FINISH_LEVEL_CALIBRATION",
  "CALIBRATE_WATER_LEVEL", "SOIL_SENSOR_ERROR", "LEVEL_SENSOR_ERROR", "LOW_WATER", "PUMP_BUSY", "ACTIVE_SESSION",
  "WAIT_PROTECTION", "SYSTEM_BUSY", "SOIL_WET", "DAILY_LIMIT", "START_FAILED",
};

// "MANUAL_DENIED_SOIL_WET" -> "SOIL_WET"
inline const char* reasonFromManualResult(const char* result) {
  static const char prefix[] = "MANUAL_DENIED_";
  if (!result || strncmp(result, prefix, sizeof(prefix) - 1) != 0) return "DEVICE_REFUSED";
  const char* reason = result + sizeof(prefix) - 1;
  for (const char* known : REASONS) if (!strcmp(reason, known)) return known;
  return "DEVICE_REFUSED";
}

// Remembers the last few command identifiers so a redelivered message is never executed twice.
struct SeenIds {
  char ids[8][37] = {};
  uint8_t next = 0;
  bool seen(const char* id) const {
    for (const auto& item : ids) if (item[0] && !strcmp(item, id)) return true;
    return false;
  }
  void remember(const char* id) {
    strncpy(ids[next], id, 36);
    ids[next][36] = '\0';
    next = (next + 1) % 8;
  }
};

}  // namespace remote
