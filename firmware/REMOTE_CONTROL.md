# Remote control of the pump (firmware 14.1)

Status: **compiles for ESP32-S3 and its decision logic is unit-tested on a computer, but it has not run on real hardware.**
Do the acceptance steps below with the pump's power disconnected before trusting it.

## How it is designed to be safe

- **Off until enabled at the device.** Remote pulses are refused until someone types `REMOTE ON` in the serial monitor. The setting is saved in flash. `REMOTE OFF` is always accepted. A remote command cannot turn it on.
- **The device decides.** A remote pulse goes through the exact path of the local `PUMP ON` command (`startManualPump`). Tank level, soil moisture, rest protection, the daily pump limit, faults and emergency stop all apply. If any check fails the device answers `REJECTED` with the reason (for example `SOIL_WET`, `WAIT_PROTECTION`, `LOW_WATER`).
- **The cloud cannot choose how long the pump runs.** The pulse length is the firmware's own `MANUAL_WATER_TIME` (1.5 s). The pulse command carries no duration.
- **Stop and emergency stop only reduce risk**, so they work even when remote pulses are off. Emergency stop latches the same lockout as the `S` serial command. **Clearing it needs the `R` command at the device.** Remote control cannot reset a fault.
- **`Stop` also pauses automatic irrigation** (it is the same code as the local `PUMP OFF`). Turn it back on with `AUTO` at the device.
- **Freshness and replay protection.** A command carries an expiry (30 s) and the device's boot identifier. The device rejects expired commands, commands for another boot, malformed identifiers and repeats of a command it already handled. A pulse that waits more than 10 s in the device's queue is dropped.
- **Cloud gates before sending**: administrator only; the device must have reported within 30 s, reported `remote_commands: true`, no emergency stop and no fault; only one command in flight. The gate is checked again when the command leaves the server.
- **No credentials in commands.** Commands travel over the device's own authenticated TLS MQTT session, on a topic only the server can publish to.

## Serial commands added

| Command | Effect |
| --- | --- |
| `REMOTE` | show whether remote control is enabled |
| `REMOTE ON` | allow remote pulses (saved) |
| `REMOTE OFF` | refuse remote pulses (saved, always accepted) |
| `NET` | now also prints the remote control state |

## Acceptance checklist (do in this order, with the pump power disconnected)

1. Flash 14.1 and confirm the boot log shows `NETWORK TASK READY` and that `REMOTE` prints `DISABLED`.
2. In the workspace, open **Irrigation** for the device. Expect "Remote control off" and the pulse button disabled with the reason shown.
3. Press **Stop pump** and **Emergency stop**. Both must be acknowledged. After the emergency stop the device must print `EMERGENCY STOP ACTIVE` and refuse everything until `R` is sent at the device.
4. Send `R`, then `REMOTE ON`. The workspace should show "Remote control enabled" within a few seconds.
5. Press **Start irrigation pulse**. With the pump disconnected, confirm the relay LED/clicks once for the firmware's pulse length, the history shows EXECUTING then COMPLETED, and a second pulse right away is refused with `WAIT_PROTECTION`.
6. Make the soil reading wet (or the tank empty) and confirm the pulse is refused with `SOIL_WET` / `LOW_WATER` and the relay does not move.
7. Switch the router or broker off for a minute while a pulse is requested. Nothing may run late: the command must time out and the relay stay off.
8. Send `REMOTE OFF` and confirm a pulse is refused with `REMOTE_DISABLED` while stop still works.
9. Only then connect the pump, using a small container of water, and repeat step 5 supervised.

Do not leave remote control enabled on an unattended installation until all steps pass.

## Tests that exist

- `firmware/tests/remote_commands_test.cpp`: identifier, timestamp, expiry, reason-mapping and duplicate logic, built with `g++ -Wall -Wextra -Werror`.
- `scripts/e2e_remote.py`: the cloud side against the real broker with a simulator that follows these rules (`simulator/device.py --physical`), including refusals, rest protection, stop, emergency stop and the remote-off case.
- `apps/web/tests/remote.spec.ts`: the same flows from the browser, in English and Arabic, with an accessibility scan.
