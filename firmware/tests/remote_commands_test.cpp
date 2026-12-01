// Host-side tests for firmware/SIQAYA_V14_0/remote_commands.h.
//   docker run --rm -v "<repo>/firmware:/f" alpine sh -c "apk add --no-cache g++ >/dev/null && g++ -std=c++17 -Wall -Wextra -o /t /f/tests/remote_commands_test.cpp && /t"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "../SIQAYA_V14_0/remote_commands.h"

static int failures = 0;
#define CHECK(condition) do { if (!(condition)) { std::printf("FAIL line %d: %s\n", __LINE__, #condition); failures++; } } while (0)

int main() {
  using namespace remote;

  // kinds: only the three known commands
  Kind kind = PULSE;
  CHECK(kindFromText("manual_pulse", kind) && kind == PULSE);
  CHECK(kindFromText("stop", kind) && kind == STOP);
  CHECK(kindFromText("emergency_stop", kind) && kind == EMERGENCY);
  CHECK(!kindFromText("reset", kind));
  CHECK(!kindFromText("MANUAL_PULSE", kind));
  CHECK(!kindFromText("", kind));
  CHECK(!kindFromText(nullptr, kind));

  // identifiers
  CHECK(validUuid("123e4567-e89b-12d3-a456-426614174000"));
  CHECK(validUuid("123E4567-E89B-12D3-A456-426614174000"));
  CHECK(!validUuid("123e4567e89b12d3a456426614174000"));
  CHECK(!validUuid("123e4567-e89b-12d3-a456-42661417400"));
  CHECK(!validUuid("123e4567-e89b-12d3-a456-42661417400g"));
  CHECK(!validUuid("123e4567-e89b-12d3-a456-4266141740000"));
  CHECK(!validUuid("\"},{\"injected\":1,\"x\":\"-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
  CHECK(!validUuid(nullptr));

  // time: known reference values (checked against Python's datetime)
  CHECK(parseUtc("1970-01-01T00:00:00Z") == 0);   // before 2020 is refused by design
  CHECK(parseUtc("2026-11-25T00:00:00Z") == 1795564800LL);
  CHECK(parseUtc("2026-11-25T01:02:03Z") == 1795564800LL + 3723);
  CHECK(parseUtc("2026-11-25T01:02:03.456789Z") == 1795564800LL + 3723);
  CHECK(parseUtc("2026-11-25T01:02:03.456789+00:00") == 1795564800LL + 3723);
  CHECK(parseUtc("2028-02-29T12:00:00Z") == 1835438400LL);             // leap day
  CHECK(parseUtc("2100-03-01T00:00:00Z") - parseUtc("2100-02-28T00:00:00Z") == 86400);   // 2100 is not a leap year
  CHECK(parseUtc("2026-11-25T01:02:03+03:00") == 0);                   // other offsets are refused, not shifted
  CHECK(parseUtc("2026-13-25T01:02:03Z") == 0);
  CHECK(parseUtc("2026-11-32T01:02:03Z") == 0);
  CHECK(parseUtc("2026-11-25T25:02:03Z") == 0);
  CHECK(parseUtc("not a date") == 0);
  CHECK(parseUtc("") == 0);
  CHECK(parseUtc(nullptr) == 0);

  // expiry: unknown time is treated as expired, never as valid
  CHECK(!expired(1000, 999));
  CHECK(expired(1000, 1000));
  CHECK(expired(1000, 1001));
  CHECK(expired(0, 5000));
  CHECK(expired(5000, 0));

  // reasons: only the cloud's vocabulary is ever sent
  CHECK(!std::strcmp(reasonFromManualResult("MANUAL_DENIED_SOIL_WET"), "SOIL_WET"));
  CHECK(!std::strcmp(reasonFromManualResult("MANUAL_DENIED_DAILY_LIMIT"), "DAILY_LIMIT"));
  CHECK(!std::strcmp(reasonFromManualResult("MANUAL_DENIED_LOW_WATER"), "LOW_WATER"));
  CHECK(!std::strcmp(reasonFromManualResult("MANUAL_DENIED_SOMETHING_NEW"), "DEVICE_REFUSED"));
  CHECK(!std::strcmp(reasonFromManualResult("MANUAL_ACCEPTED"), "DEVICE_REFUSED"));
  CHECK(!std::strcmp(reasonFromManualResult(nullptr), "DEVICE_REFUSED"));

  // duplicates: redelivery is ignored, and the memory is a bounded ring
  SeenIds seen;
  CHECK(!seen.seen("a"));
  seen.remember("a");
  CHECK(seen.seen("a"));
  for (int i = 0; i < 8; i++) { char id[8]; std::snprintf(id, sizeof(id), "id%d", i); seen.remember(id); }
  CHECK(!seen.seen("a"));            // the oldest entry is forgotten after eight newer ones
  CHECK(seen.seen("id7"));

  std::printf(failures ? "%d FAILED\n" : "all remote command checks passed\n", failures);
  return failures ? 1 : 0;
}
