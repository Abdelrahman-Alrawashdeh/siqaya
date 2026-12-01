# SIQAYA development guide

SIQAYA pairs a corporate website and operational workspace with a FastAPI service, a TLS MQTT telemetry worker and an ESP32-S3 development firmware fork.

Read [implementation status](implementation-status.md) for verification results and remaining scope, [architecture](architecture.md) for service boundaries and [firmware setup](../firmware/README.md) for the ESP32 development procedure.

## Local web and API

Use Node.js 24 and Python 3.13 or newer. Launch the API and web from separate terminals. For a local HTTP session set `SECURE_COOKIE=false` in the API shell. The default database for this workflow is a local SQLite file.

```sh
cd apps/api
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m app.operator bootstrap "SIQAYA Demo" admin@example.test --demo
python -m uvicorn app.main:app --port 8000
```

```sh
cd apps/web
npm ci
npm run dev
```

Visit http://localhost:3000. The workspace lets an administrator create farms and zones, review their audit history, and read current and recent device telemetry. OpenAPI is available at http://localhost:8000/docs in local development.

Under **Organization access**, administrators can create and edit custom roles, assign them to existing viewer memberships, and restore the default Viewer role. A custom role replaces the viewer permissions for that organization. Permissions are checked on the API and live telemetry stream. Run `alembic upgrade head` before starting the updated API.

Administrators manage the organization from the workspace: invite, promote, demote, remove and issue password reset links for members, create and delete roles, register and deactivate devices, and see everything in the audit history. Every user can change their password and sign out everywhere from **Settings**. The first administrator is still created with `python -m app.operator bootstrap`.

Administrators can also generate an invitation for an email address and share the link directly with the recipient. The link expires after 48 hours and is consumed when the membership is created. Existing users sign in with the invited account before accepting. New users set a password when opening the invitation.

Select a device to export telemetry as CSV or Excel, or download a PDF summary with valid counts, minimums, averages and maximums. Select dates in UTC to narrow the result. Exports cover up to the latest 2,000 matching readings. The report endpoints accept timezone-aware `start` (inclusive) and `end` (exclusive) query parameters. The generators use [XlsxWriter](https://xlsxwriter.readthedocs.io/workbook.html) and [ReportLab](https://docs.reportlab.com/reportlab/userguide/ch5_platypus/).

Administrators in demo organizations can send a 1–10 second manual pulse, stop or emergency stop to the connected simulator. Run the simulator with enough readings to keep it online while testing. Commands require recent telemetry, are bound to the simulator's current boot and expire after 30 seconds. The history distinguishes broker dispatch from a simulator acknowledgment and preserves uncertain outcomes. The simulator stays in emergency lockout until restarted. This command path uses dedicated MQTT topics for the simulator.

Open **Irrigation digital twin** to inspect the representative irrigation layout. Its tank fill and pump state use the selected device's latest valid telemetry. The scene loads on demand and renders on telemetry, resize or camera changes. [Three.js rendering on demand](https://threejs.org/manual/pages/rendering-on-demand.html)

The public website is available in [English](/) and [Arabic](/ar). The language switch preserves the public section where possible.

## Run everything live on one computer

Needs Docker Desktop. This starts the TLS broker (Mosquitto with Dynamic Security) and Redis in Docker, and the ingest worker, API and web on the host.

```powershell
python scripts\local_setup.py --lan-ip <this computer's Wi-Fi/LAN address> --database sqlite:///C:/path/siqaya.db   # once
.\scripts\siqaya-local.ps1 start        # also: status, stop, restart, build
```

In **Devices**, register a device: its broker account is created automatically and the firmware values (broker address, device name, password, CA certificate) are shown once, ready to paste into `secrets.h`. From the command line, `python scripts\firmware_secrets.py <device_id>` writes `firmware/SIQAYA_V14_0/secrets.h` for you, and `python scripts\check_device_link.py` verifies the device's connection path without publishing anything. `python scripts\e2e_live.py <demo admin email> <password>` exercises the whole pipeline with a simulated device in a demo organization.

If a device cannot reach the broker, allow TCP 8883 inbound in Windows Firewall (administrator): `New-NetFirewallRule -DisplayName "SIQAYA MQTT" -Direction Inbound -Protocol TCP -LocalPort 8883 -Action Allow`.

## Compose and native telemetry

1. Copy `.env.example` to `.env` and supply distinct, strong database and worker passwords. Set `SECURE_COOKIE=false` only for local development over HTTP. Set `SIQAYA_WEB_ORIGIN` to the exact web origin you open.
2. Create `infrastructure/mosquitto/runtime`. Place `server.crt`, `server.key` and `ca.crt` there. The CA must include certificate-signing key usage. The broker certificate needs a SAN for `mqtt` (internal worker) and the externally configured broker hostname. The worker and simulator validate the certificate chain and hostname.
3. Use `mosquitto_passwd -c passwords ingest-worker` to initialize the broker password file with the worker's password. Use `mosquitto_passwd passwords <device_id>` to add each device under its exact identifier. The broker's container user needs read access to the password file and server key. Check ownership again after updating the password file, since generating it as root can leave it unreadable to the broker. Apply changes by restarting the broker in this development setup.
4. Run `docker compose up --build -d`. Compose applies database migrations before the API and worker start.
5. Run `docker compose exec api python -m app.operator bootstrap "SIQAYA Demo" admin@example.test --demo`. Sign in and create a farm and a zone. The inventory response contains the zone ID.
6. Run `docker compose exec api python -m app.operator device <zone_id> <device_id>`. This registers the device in the selected zone. The same broker account from step 3 must exist before connecting.
7. Set `MQTT_HOST`, `MQTT_CA_FILE` and `SIQAYA_DEVICE_PASSWORD` in the simulator shell. Set `MQTT_PORT` when the broker uses a host port other than 8883. Install the API requirements, then run `python simulator/device.py <device_id>` from the workspace root. Simulator readings are accepted only into demo organizations.

`python scripts/compose_smoke.py` validates an isolated Compose stack with short-lived credentials. The smoke script supports `SIQAYA_SMOKE_PROJECT` and `SIQAYA_SMOKE_ORIGIN` for alternate Compose projects and web ports. It creates demo data and expects a broker account named `demo-check`. Run it only against a disposable test stack.

The browser uses REST as the source of record. Redis and WebSockets notify clients when a reading is available. PostgreSQL and Redis have no published host ports in Compose. The included configuration binds web and MQTT to loopback by default. For a field deployment, configure an HTTPS reverse proxy, exact web origin, broker hostname and proper certificate chain.

For a database backup, use a trusted administrator shell to run `docker compose exec -T postgres pg_dump -Fc -U siqaya -f /tmp/siqaya.dump siqaya` and copy the binary dump out with `docker compose cp postgres:/tmp/siqaya.dump ./siqaya.dump`. Restore first to a separate database with `pg_restore`, then validate migrations and tenant data before using it operationally. Keep credential and TLS recovery material in a separate protected backup.

## Verification

```sh
cd apps/api
python -m pip install pytest httpx
python -m pytest
```

```sh
cd apps/web
npm run build
npx playwright install chromium
npx playwright test
```

Set `SIQAYA_BROWSER` to a compatible browser executable to use an existing installation. Set `SIQAYA_SCREENSHOTS` to a directory to retain browser screenshots.
Set `SIQAYA_TEST_PORT` to select the browser test server port. Set `SIQAYA_REUSE_TEST_SERVER=true` to use a web server you already started on that port. To exercise the sign-in, inventory and audit flow, run the local API with migrations applied and set `SIQAYA_TEST_ADMIN_EMAIL` and `SIQAYA_TEST_ADMIN_PASSWORD` to an administrator with a disposable demo organization. The test creates records in that organization.
Set `SIQAYA_TEST_VIEWER_EMAIL` to a disposable viewer account in the same organization to also test creating, assigning and editing roles.
Set `SIQAYA_TEST_REPORT_DEVICE` to a device in the disposable demo organization to test report downloads. The browser invitation scenario creates a disposable viewer account in that organization.
Set `SIQAYA_TEST_SOFTWARE_WEBGL=true` to run the digital twin check with Chromium's software renderer and require it to open the 3D scene.

## Public demo build

`NEXT_PUBLIC_DEMO=1` turns the web app into a static export whose workspace talks to an in-browser emulation of the API (`apps/web/lib/demo`). Run `npm run build:demo` in `apps/web` to produce `apps/web/out`, `npm run screenshots` to refresh the README images from it, and `npm run deploy:demo` to publish it to Cloudflare Pages.

## Production deployment

`deploy/` holds a production kit (automatic HTTPS, PostgreSQL, Redis, Mosquitto with automatic device accounts, worker, nightly backups). Start with `deploy/README.md`. It has been validated as configuration but not yet run on a real server.
