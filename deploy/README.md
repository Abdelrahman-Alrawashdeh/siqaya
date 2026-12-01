# SIQAYA production deployment

One Linux server (or any Docker host), three open ports: **80/443** (the web app, HTTPS certificates are obtained and renewed automatically by Caddy) and **8883** (devices, MQTT over TLS).

> **Status:** this kit has been written and its configuration validated (`docker compose config`), but it has **not** been run on a real server. Treat the first deployment as an acceptance test and walk the checklist below.

## What runs

| Service | Role |
|---|---|
| `caddy` | HTTPS, HSTS, routes `/api/*` (including the live WebSocket) to the API and everything else to the web app |
| `web` | Next.js workspace and public site |
| `api` | FastAPI (sessions, management, remote control, device provisioning) |
| `worker` | Receives device telemetry from the broker and stores it |
| `mqtt` | Mosquitto with Dynamic Security: the API creates device accounts itself |
| `mqtt-init` | One-shot: creates the worker's broker account, then exits |
| `migrate` | One-shot: applies database migrations |
| `postgres`, `redis` | Data store; Redis only relays live updates |
| `backup` | Nightly `pg_dump` into `deploy/backups/`, kept `BACKUP_KEEP_DAYS` (default 14) |

## Install

```bash
python deploy/bootstrap.py --domain siqaya.example.com --mqtt-host mqtt.siqaya.example.com
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production run --rm api \
  python -m app.operator bootstrap "Your organization" you@example.com
```

`bootstrap.py` generates every secret (`deploy/.env.production`, git-ignored), a private CA and the broker certificate (`deploy/runtime/`), and the broker administrator. DNS for both names must point at the server before the first start so Caddy can obtain the certificate.

**Email (optional).** Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY` (`starttls`/`ssl`/`none`), `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_FROM` to `.env.production`. Without them the workspace still works: administrators receive invitation and reset links on screen and share them by hand, and the "forgot password" link stays hidden.

**Devices.** Register a device in the workspace (Devices → Register). SIQAYA creates its broker account and shows the secrets block to paste into the firmware, including the CA certificate. Devices connect to `MQTT_PUBLIC_HOST:8883`.

## Operate

```bash
alias siq='docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production'
siq ps                      # health of every service
siq logs -f api worker      # follow logs
siq up -d --build           # update after pulling new code (migrations run automatically)
```

**Restore a backup** (stops writes first):

```bash
siq stop api worker web
siq exec -T postgres pg_restore -U siqaya -d siqaya --clean --if-exists < deploy/backups/siqaya-YYYYMMDD-HHMMSS.dump
siq start api worker web
```

Copy `deploy/backups/` **off the server** regularly; a backup on the same disk is not a disaster backup. Also keep `deploy/runtime/` (CA and dynamic-security.json) and `.env.production` somewhere safe; losing the CA means re-flashing every device.

## Acceptance checklist (do this before relying on it)

- [ ] `https://DOMAIN` loads over a valid certificate; `http://` redirects.
- [ ] `siq ps` shows api, mqtt, postgres, redis healthy; `worker` running; `mqtt-init` and `migrate` exited 0.
- [ ] Sign in, change the administrator password, register a test device, copy credentials into a simulator (`simulator/device.py`) and see readings appear **live** in the workspace.
- [ ] Take a manual backup (`siq exec backup sh -c 'pg_dump -h postgres -U siqaya -Fc siqaya > /backups/manual.dump'`) and restore it on a scratch copy.
- [ ] Port 8883 reachable from the devices' network; ports 5432, 6379 and 8000 are **not** reachable from outside.
- [ ] Remote irrigation: follow `firmware/REMOTE_CONTROL.md` with the pump **disconnected** before ever enabling it.

## Not included

Multi-factor sign-in, scheduled report delivery, high availability / replicas, external log shipping and monitoring alerts. Add uptime monitoring against `https://DOMAIN/api/v1/health`.
