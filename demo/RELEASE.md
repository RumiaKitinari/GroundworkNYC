# Groundwork NYC release

The dashboard runs Flask under Gunicorn on one host. SQLite accounts and workspaces use the persistent `accounts` volume. The team data directory mounts read-only at `/app/data`. Use a local filesystem with SQLite locking and keep the same Compose project name across upgrades.

## Configure the host

1. Install Docker with Compose. Install the integrated release under `data/integrated/current` or `data/integrated/restaurant_bar_location_data_ready`. Keep the relative structure of its entities, geography, access bundles and OSM files. [Data package details](OTIS_LOCAL_SETUP.md)
2. Copy `.env.example` to a private `.env`, restrict it to the service owner (`chmod 600 .env`), and supply the settings below. The dashboard Compose file sets `APP_ENV=production` and uses SQLite.
3. Route HTTPS through a reverse proxy to `127.0.0.1:8000`. Configure the proxy to log paths without query strings, and exclude cookies, form bodies and authorization headers. Set `GROUNDWORK_TRUST_PROXY=1` only behind one trusted proxy that overwrites the forwarded client IP and has exclusive access to the upstream.
4. Back up existing accounts before upgrading. For a standalone installation, run `sqlite3 instance/accounts.sqlite3 ".backup '/private/backup/accounts-before-upgrade.sqlite3'"` with a fresh destination in a restricted directory. A first container installation creates an empty volume. For migration from an existing installation, first restore a tested SQLite backup into the volume at `/app/instance/accounts.sqlite3`, owned by the image's `groundwork` user with mode 0600. Retain the signing key.
5. Start the service, then monitor both readiness and free volume space.

```bash
docker compose -f compose.dashboard.yaml config --quiet
docker compose -f compose.dashboard.yaml up --build -d
curl --fail http://127.0.0.1:8000/healthz
curl --fail http://127.0.0.1:8000/readyz
```

Startup applies transactional account migrations before Gunicorn accepts requests. Liveness checks the HTTP process. Readiness opens the account schema and loads the active screening dataset. Older password accounts verify their address before signing in. Their workspace and revision survive the migration.

## Backups

For a running Compose service, create a consistent SQLite snapshot in the container's temporary directory, then copy it to a protected backup destination on the host. Use a new destination for each backup. Keep a separate encrypted copy, with the signing key in the secret store.

```bash
umask 077
snapshot=$(docker compose -f compose.dashboard.yaml exec -T dashboard python -c 'import sqlite3,tempfile; p=tempfile.mkstemp(suffix=".sqlite3")[1]; src=sqlite3.connect("file:/app/instance/accounts.sqlite3?mode=ro",uri=True); dst=sqlite3.connect(p); src.backup(dst); print(p)')
docker compose -f compose.dashboard.yaml cp "dashboard:${snapshot}" "./accounts-$(date -u +%Y%m%dT%H%M%SZ).sqlite3"
docker compose -f compose.dashboard.yaml exec -T dashboard unlink "$snapshot"
```

Test a restore using a fresh private directory or volume. Check `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on the restored copy, then verify the schema and saved workspace using a designated test account. Keep the pre-upgrade snapshot for rollback with the matching application version.

## Provider settings and acceptance

| Setting | Required value |
| --- | --- |
| `GROUNDWORK_PUBLIC_ORIGIN` | External HTTPS origin, including any non-default port, without a path. |
| `GROUNDWORK_SECRET_KEY` | Stable signing secret. Generate once with `python -c 'import secrets; print(secrets.token_hex(32))'`. |

Enable Email/Password and Google in Firebase Authentication, select the Google provider support email, authorize the browser hostname and enforce a password length of 8–38 characters. The account preview uses localhost. Firebase handles email delivery. Groundwork uses the public Firebase web API key for end-user authentication.

For a live acceptance check use a designated test account and two controlled inboxes. Register, confirm delivery and verify the address. Save a concept, sign out, request a reset and sign back in with the new password. Change the address in Settings, confirm the new inbox, and verify the same workspace under the new login. Delete only the designated test account. The automated tests use an isolated Firebase test double and do not establish live delivery.
