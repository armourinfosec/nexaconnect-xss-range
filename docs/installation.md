# Installation

> NexaConnect is **intentionally vulnerable**. Install it only on a machine you control, keep the default
> `127.0.0.1` binding, and remove it with `./nexaconnect down` when you are finished.

## Requirements

| Requirement | Notes |
|---|---|
| Docker Engine 24+ with Docker Compose v2 | Docker Desktop on macOS/Windows or Docker Engine on Linux |
| About 3 GB of disk space | The validator image is based on the official Playwright image (Chromium included) |
| Free ports 8280 and 8290 on 127.0.0.1 | Change them in `.env` if needed. The defaults avoid 8080, where Burp Suite's proxy listens. |
| bash and curl | Used by the `nexaconnect` helper (on Windows use WSL 2 or Git Bash) |
| Optional: Node.js 24+, Python 3 | Only for `python3 main.py --screenshot/--self-test` and running services without Docker |

The first build downloads `node:24-bookworm-slim`, `mcr.microsoft.com/playwright:v1.65.1-noble` and
`nginx:1.27-alpine`, and the npm packages pinned in each service's `package-lock.json`. After that the lab
runs completely offline: the lab network has no route to the internet.

## Start

```bash
./nexaconnect up
```

The script:

1. creates `.env` from `.env.example` with a random `LAB_CONTROL_TOKEN` (first run only);
2. builds the `app`, `dashboard` and `validator` images and starts the four services;
3. waits until NexaConnect and the dashboard answer, then prints the URLs.

| URL | Service |
|---|---|
| <http://localhost:8290> | XSS Academy training dashboard — start here |
| <http://localhost:8280> | NexaConnect (sign in as `alex.rivera` / `nexa-lab-2026`) |

`python3 main.py` does the same and then opens the dashboard in your browser.

## Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `BIND_ADDRESS` | `127.0.0.1` | Host address the gateway publishes on. Changing it exposes the vulnerable app; the script warns. |
| `APP_PORT` | `8280` | NexaConnect port on the host |
| `DASHBOARD_PORT` | `8290` | Dashboard port on the host |
| `LAB_CONTROL_TOKEN` | random | Shared secret for the app's internal lab-control API |
| `LAB_ACCOUNT_PASSWORD` | `nexa-lab-2026` | Password of every synthetic account |

After changing `.env`, run `./nexaconnect up` again.

## Verify the installation

```bash
./nexaconnect test
```

This runs 70 Playwright tests in the lab network (about 3 minutes): for each of the 31 labs the reference
exploit must execute on the vulnerable build and must not execute on the secure build, plus five business
workflow and branding tests (NexaConnect never shows the Armour Infosec brand) and three dashboard theme and
branding tests (`--grep @dashboard`). Reports are written to `reports/results.json` and `reports/html/index.html`. To run one lab:
`./nexaconnect test --grep dom-files-hash-route`.

For a quicker check without Docker (Node.js 24 required): `python3 main.py --self-test self-test.json`.

## Stop and remove

```bash
./nexaconnect down
```

This stops and removes the containers, both networks, the progress volume and the three lab images. Base
images (`node`, `playwright`, `nginx`) are kept; remove them with `docker image rm` if you no longer need them.
`./nexaconnect stop` only stops the containers and keeps your dashboard progress.

## Running without Docker (development)

```bash
cd services/app && npm ci && node scripts/build-client.mjs && node src/server.js        # :3000, control :9100
cd services/validator && npm ci && APP_ORIGIN=http://127.0.0.1:3000 PUBLIC_APP_ORIGINS=http://127.0.0.1:3000 node src/server.js
cd services/dashboard && npm ci && PUBLIC_APP_ORIGIN=http://127.0.0.1:3000 DASHBOARD_ORIGINS=http://127.0.0.1:4000 node src/server.js
```

All three bind to `127.0.0.1` by default. Chromium for the validator is taken from the Playwright cache, or set
`CHROMIUM_PATH`. Without Docker there is no network isolation, so prefer the Compose setup for training.
