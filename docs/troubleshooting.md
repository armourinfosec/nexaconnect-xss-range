# Troubleshooting

## Startup

| Symptom | Cause and fix |
|---|---|
| `./nexa-lab up` says *port is already allocated* | Something else uses 8280 or 8290. Set `APP_PORT`/`DASHBOARD_PORT` in `.env` and run `./nexa-lab up` again. |
| *Services did not become ready* | Check `./nexa-lab logs app` and `./nexa-lab logs dashboard`. The first build needs internet access to download base images and npm packages. |
| `permission denied: ./nexa-lab` | `chmod +x nexa-lab`, or run `bash nexa-lab up`. |
| Docker on Windows | Use WSL 2 and run the commands inside your Linux distribution. |
| `docker compose` not found | Install Docker Compose v2 (the `docker compose` plugin, not the old `docker-compose` binary). |

## Dashboard

| Symptom | Cause and fix |
|---|---|
| Header shows *NexaConnect unreachable* or *Validator unreachable* | A container is unhealthy: `./nexa-lab status`, then `./nexa-lab logs <service>`. |
| *This lab is not running. Launch it first* | Another lab (or none) is active in NexaConnect. Select **Launch lab**; this also resets the database. |
| *Links must point at NexaConnect* | Delivered links must start with `http://localhost:8280` or `http://127.0.0.1:8280` (or your configured `APP_PORT`). External URLs are never visited. |
| *For this lab the victim only follows links to …* | The link targets a different feature from the lab's route. |
| *No script execution observed* | The payload did not run in the victim's session, or ran on another page. Open the result's *Console* and *Page errors* sections: syntax errors from broken-out JavaScript appear there. |
| *Script ran, but not where the lab expects* | A dialog fired on a different route (for example on your own page before the victim's step). Make the payload execute on the lab's route. |
| I solved the lab in my browser but verification fails | Stored payloads must exist in the **current** lab instance. Relaunching or resetting wipes them; repeat the exploit after the last launch. |
| Patched build shows "no execution" immediately | Launching the patched build resets the database. Repeat your exploit first, then run the check. |
| `document.domain` is `nexaconnect` in the result | Expected: the victim browser reaches the app through the internal hostname `nexaconnect` (see architecture.md). |

## NexaConnect

| Symptom | Cause and fix |
|---|---|
| Signed out unexpectedly | Launching or resetting a lab revokes all sessions. Sign in again. |
| Old search history or drafts disappeared | The workspace instance id changes on every launch, and the app clears `nc.*` keys in `localStorage`. |
| `<script>alert(1)</script>` does nothing | Correct for labs whose sink is `innerHTML`, `insertAdjacentHTML` or `outerHTML`: inserted script elements never run. Use an event handler. |
| Agent console or admin pages return 403 | They are for `marcus.oyelaran` (agent) and `dana.whitfield` (admin). Your account is a member. |
| An editor strips my markup | Switch the editor to **`</> HTML`** mode before typing raw HTML. Toggling back to visual mode sanitises the content in your browser. |
| Form refuses my ticket reference | That is the client-side validation the lab asks you to bypass (send the request directly). |

## Regression tests

| Symptom | Cause and fix |
|---|---|
| `ERR_SSL_PROTOCOL_ERROR` for `http://app:3000` | Chromium upgrades `.app` hosts to HTTPS (HSTS preload). The validator must use `APP_ORIGIN=http://nexaconnect:3000` (the default in docker-compose.yml). |
| Reports folder empty | Passing `--reporter=…` to `./nexa-lab test` replaces the configured JSON/HTML reporters. Run without it to get `reports/`. |
| Tests fail after editing code | Rebuild the images: `./nexa-lab up` rebuilds before starting. The browser bundles are rebuilt inside the app image. |
| Running tests outside Docker | Start the app locally and run `APP_ORIGIN=http://127.0.0.1:3000 CONTROL_URL=http://127.0.0.1:9100 npx playwright test` in `services/validator` (set `CHROMIUM_PATH` if the matching Playwright browser is not installed). |

## Reset everything

```bash
./nexa-lab reset            # stop all labs: secure profile, fresh database
./nexa-lab down             # remove containers, networks, the progress volume and lab images
./nexa-lab up               # start again from scratch
```

Dashboard progress can also be cleared from **Progress → Reset all progress**.
