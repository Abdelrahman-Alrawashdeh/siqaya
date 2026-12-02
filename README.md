<div align="center">


<img src="apps/web/public/brand/siqaya-mark.png" alt="SIQAYA" width="88" />

# SIQAYA · سِقاية

**Intelligence in Every Drop.**
Precision irrigation and environmental intelligence: ESP32 field devices, a secure IoT cloud and a bilingual operations workspace.

[**Live demo**](https://siqaya.pages.dev) · [Arabic site](https://siqaya.pages.dev/ar) · [Architecture](#architecture) · [Run locally](#run-locally)

![Next.js](https://img.shields.io/badge/Next.js_16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![MQTT](https://img.shields.io/badge/MQTT_over_TLS-660066?logo=mqtt&logoColor=white)
![ESP32](https://img.shields.io/badge/ESP32--S3-E7352C?logo=espressif&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?logo=threedotjs&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-2496ED?logo=docker&logoColor=white)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-F38020?logo=cloudflarepages&logoColor=white)

<img src="docs/screenshots/landing.jpg" alt="SIQAYA landing page" width="100%" />

</div>

## Overview

SIQAYA connects soil, climate and tank sensors in the field to a multi-tenant cloud workspace. An ESP32-S3 controller runs the irrigation safety logic locally and reports telemetry over TLS MQTT. The cloud validates every message against the device's identity, stores it, and streams it to a workspace where growers watch live conditions, inspect a 3D digital twin of the irrigation system, analyse trends, export reports and send remote pump commands under strict safety gates.

> **Try it now:** the [live demo](https://siqaya.pages.dev/auth/login) runs the complete workspace in your browser with synthetic data.
> Sign in with **`demo@siqaya.app`** / **`siqaya-demo`** (pre-filled). Nothing you do there leaves your browser.

## The SIQAYA unit

The field device is a compact planter designed and 3D printed for SIQAYA: a soil bed and water tank in one enclosure, an ESP32-S3 controller with its sensors and pump, and a rod-mounted grow light switched by the measured light level. It streams live to the SIQAYA workspace.

| Built and running | 3D design |
| --- | --- |
| <img src="docs/hardware/siqaya-unit.jpg" alt="The SIQAYA unit with herbs growing" height="340" /> | <img src="docs/hardware/siqaya-unit-3d.jpg" alt="3D design of the SIQAYA unit" height="340" /> |

**3D print files:** download the printable model of the unit (STL) from [Thingiverse](https://www.thingiverse.com/thing:7391510).

## Screenshots

| Workspace overview | Live telemetry |
| --- | --- |
| <img src="docs/screenshots/overview.png" alt="Workspace overview" /> | <img src="docs/screenshots/telemetry.png" alt="Live telemetry" /> |
| **Irrigation digital twin (Three.js)** | **Historical analytics** |
| <img src="docs/screenshots/digital-twin.png" alt="Digital twin" /> | <img src="docs/screenshots/analytics.png" alt="Analytics" /> |
| **Remote irrigation control** | **Roles and access** |
| <img src="docs/screenshots/irrigation.png" alt="Irrigation control" /> | <img src="docs/screenshots/access.png" alt="Access management" /> |
| **Arabic, fully mirrored (RTL)** | **Sign in** |
| <img src="docs/screenshots/workspace-ar.png" alt="Arabic workspace" /> | <img src="docs/screenshots/sign-in.png" alt="Sign in" /> |

<details>
<summary><b>Public website</b></summary>

| Scroll story | Arabic home page | Platform |
| --- | --- | --- |
| <img src="docs/screenshots/story.jpg" alt="Story" /> | <img src="docs/screenshots/arabic.jpg" alt="Arabic home" /> | <img src="docs/screenshots/platform.jpg" alt="Platform" /> |

</details>

## Features

**Field device (ESP32-S3 firmware)**
- Soil moisture, air temperature and humidity, water temperature, tank level, light and pH sensing with per-sensor validity flags.
- Local irrigation engine: pump deadlines, dry confirmation, soaking, adaptive continuation, water-level interlocks, daily budget and persistent fault handling.
- Native TLS MQTT telemetry with a device-specific account, OLED display and serial controls.
- Remote pulse, stop and emergency stop. Remote control is **off by default** and can only be enabled on the device itself.

**Cloud platform**
- FastAPI service with Argon2 passwords, revocable cookie sessions, sign-in throttling and tenant isolation on every query.
- MQTT ingest worker that binds every payload to the authenticated topic and device before it is stored.
- Automatic device credentials through Mosquitto Dynamic Security: issued once, rotated or disabled from the workspace, never stored.
- Live updates through Redis and WebSockets, with REST as the source of record.
- Command pipeline with expiry, idempotency, boot binding and acknowledgments; uncertain outcomes are preserved, never guessed.

**Operations workspace**
- Live telemetry, device health, alerts and in-app notifications for open alerts and silent devices.
- Three.js digital twin driven by the latest tank and pump readings, rendered on demand.
- Hourly and daily analytics, CSV / Excel / PDF exports and a customizable dashboard.
- Farms, zones and devices; administrators, viewers and custom roles; invitations, password reset links and a full audit history.
- English and Arabic with a mirrored RTL layout, light and dark themes, WCAG 2.2 AA checks with axe-core.

**Public website**
- Cinematic landing page with an eight-chapter scroll story, a refractive WebGL droplet and five rendered CGI films.

## Architecture

```mermaid
flowchart LR
    subgraph Field
        D["ESP32-S3<br/>SIQAYA firmware"]
    end
    subgraph Cloud
        B["Mosquitto<br/>TLS + Dynamic Security"]
        W["Ingest worker"]
        A["FastAPI<br/>SIQAYA Core"]
        P[("PostgreSQL")]
        R[("Redis")]
        N["Next.js<br/>web + workspace"]
    end
    U(["Browser"])

    D -- "telemetry · MQTT 8883" --> B
    B -- "commands" --> D
    B --> W
    W --> P
    W -- "notify" --> R
    A <--> P
    A <--> R
    A -- "commands" --> B
    N -- "/api/v1 proxy" --> A
    U -- "HTTPS" --> N
    U -. "WebSocket live updates" .-> A
```

The firmware is always the final authority on physical safety: the cloud can ask for a pulse, but the device decides whether it is safe to run the pump. More detail in [docs/architecture.md](docs/architecture.md), [docs/implementation-status.md](docs/implementation-status.md) and the full [development guide](docs/development.md).

### How the public demo works

The demo at [siqaya.pages.dev](https://siqaya.pages.dev) is a static export of the same Next.js app (`NEXT_PUBLIC_DEMO=1`). An in-browser module ([`apps/web/lib/demo`](apps/web/lib/demo)) answers the workspace's `/api/v1` requests and live WebSocket with the same routes and payload shapes as the real API, and generates deterministic synthetic telemetry for three demo devices. Reports are built in the browser as real CSV, XLSX and PDF files. The production build is unaffected.

## Tech stack

| Layer | Technologies |
| --- | --- |
| Web | Next.js 16, React 19, TypeScript, Three.js, GSAP, Lucide, Manrope and IBM Plex Sans Arabic |
| API | Python 3.13, FastAPI, SQLAlchemy, Alembic, Pydantic, Argon2, ReportLab, XlsxWriter |
| Data and messaging | PostgreSQL, Redis, Mosquitto (MQTT over TLS, Dynamic Security), WebSockets |
| Firmware | ESP32-S3, Arduino core 3.x, FreeRTOS tasks, ArduinoJson 7, OLED SSD1306, DHT, DS18B20, BH1750 |
| Hardware | 3D-designed and 3D-printed enclosure (Creality Ender-3 V3 SE), soil and water-level sensors, pump relay, grow light |
| Quality | Pytest, Playwright, axe-core |
| Operations | Docker Compose, Caddy (automatic HTTPS), nightly backups, Cloudflare Pages for the demo |
| Media | Python CGI pipeline rendering the website films, FFmpeg encoding |

## Repository structure

```
apps/
  api/          FastAPI service, ingest worker, Alembic migrations and tests
  web/          Next.js public website and operations workspace (+ in-browser demo in lib/demo)
firmware/
  SIQAYA_V13_1/ ESP32-S3 hardware baseline
  SIQAYA_V14_0/ native TLS MQTT telemetry and remote commands
  tests/        host unit tests for the remote command logic
simulator/      device simulator that speaks the real MQTT protocol
infrastructure/ local broker and services configuration
deploy/         production kit: Caddy HTTPS, PostgreSQL, Redis, Mosquitto, backups
media/          scripts that render and encode the website films
scripts/        local setup, device provisioning and end-to-end checks
docs/           architecture, development guide, status, screenshots, project report and presentation
```

## Run locally

Requirements: Node.js 24, Python 3.13, and Docker Desktop for the full stack.

**Web and API only** (SQLite, no broker):

```sh
cd apps/api
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m app.operator bootstrap "SIQAYA Demo" admin@example.test --demo
SECURE_COOKIE=false python -m uvicorn app.main:app --port 8000
```

```sh
cd apps/web
npm ci
npm run dev        # http://localhost:3000
```

**Everything on one computer** (TLS broker, Redis, worker, API and web):

```powershell
python scripts\local_setup.py --lan-ip <this computer's LAN address> --database sqlite:///C:/path/siqaya.db   # once
.\scripts\siqaya-local.ps1 start        # also: status, stop, restart, build
```

Register a device in **Devices** and the workspace creates its broker account and shows the firmware values once. `python scripts/firmware_secrets.py <device_id>` writes them straight into `firmware/SIQAYA_V14_0/secrets.h`.

**Docker Compose and production:** copy `.env.example` to `.env`, then `docker compose up --build -d`. The production kit in [`deploy/`](deploy/README.md) adds automatic HTTPS, Dynamic Security and nightly backups.

**Firmware:** see [firmware/README.md](firmware/README.md). Copy `secrets.example.h` to `secrets.h`; it stays out of source control.

## Tests

```sh
cd apps/api && python -m pytest
cd apps/web && npm run build && npx playwright test
```

`scripts/compose_smoke.py` runs a full Docker Compose integration check that exercises TLS MQTT, broker isolation, live notifications, exports and remote commands against a disposable stack.

## Deploy the demo

```sh
cd apps/web
npm run build:demo      # static export in apps/web/out
npm run deploy:demo     # publishes to Cloudflare Pages (project "siqaya")
```

## Team

| | |
| --- | --- |
| **Abdelrahman Alrawashdeh** | Full Stack Developer & Cybersecurity Engineer (lead) |
| **Abdelrahman Al-Omari** | IoT |

---

<div align="center"><sub>SIQAYA · سِقاية — Intelligence in Every Drop.</sub></div>
