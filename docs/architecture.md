# SIQAYA architecture

Next.js serves corporate and operational views. Browser requests use a same-origin API proxy. FastAPI owns identity and tenant filtering. PostgreSQL stores organizations, users, sessions, device identities and telemetry. A separate MQTT worker validates device topic and payload binding before persistence. Devices authenticate to Mosquitto with device-specific credentials and topic ACLs. Local firmware evaluates physical irrigation safety.

V13.1 is the hardware baseline. Its network task is separate from the main loop. The local engine owns pump deadlines, dry confirmation, soaking, adaptive continuation, water-level interlocks, budget accounting and persistent fault handling.

## Implementation checklist

- [x] Inspect attachments and workspace.
- [ ] Verify foundation builds and startup.
- [ ] Verify identity and tenant isolation.
- [ ] Verify TLS MQTT provisioning and simulator ingestion.
- [ ] Implement and validate commands and configuration lifecycle.
- [ ] Compile and independently validate V14 firmware.
- [ ] Complete operational modules, 3D, localization and accessibility.
- [ ] Run full integration, browser and deployment acceptance.
