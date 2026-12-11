# Spatial Backend

The optional spatial backend adds FastAPI endpoints, PostGIS spatial storage and Redis tile caching to the Flask dashboard. Flask remains mounted at `/`, preserving account, menu, planning and dashboard APIs. OpenAPI documentation is available at `/docs` on the combined service.

The [standard dashboard launcher](../README.md#run-locally) does not require these services. Use this configuration for database-backed spatial publication and vector-tile delivery.

## Local Setup

Use a checkout of the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis) for the commands below. Install the bundled application assets and the additional backend dependencies from its repository root:

```sh
python3.12 start_groundwork.py --setup-only
.venv/bin/python -m pip install -r backend/requirements-dashboard.txt
```

Create a private `.env` from `.env.example`. Replace placeholder secrets with separate generated values. Supply `POSTGRES_PASSWORD` and `GROUNDWORK_SECRET_KEY`; an explicit `DATABASE_URL` can replace the Compose database connection settings. Do not commit `.env` or credentials.

```sh
docker compose up -d db redis migrate
.venv/bin/python run_local.py --check
.venv/bin/python run_local.py --port 5003
```

Open **http://127.0.0.1:5003** for the combined dashboard and **http://127.0.0.1:5003/docs** for its spatial API documentation. Compose binds PostgreSQL and Redis to loopback ports 15432 and 16379. `run_local.py` checks PostGIS before starting and does not silently substitute a standalone Flask server. Redis is optional for serving tiles: cache misses or outages fall through to PostGIS.

On Windows, use the virtual environment's `Scripts/python.exe` for `.venv/bin/python` commands. Docker images and architecture requirements are defined in `compose.yaml`.

## Spatial Publication

Spatial layers are computed offline. Set `DATABASE_URL` in the exporter process, then publish a concept query using a new snapshot identifier:

```sh
PYTHONPATH=backend .venv/bin/python -m groundwork_backend.cli export-screening \
  --snapshot screening_example_20261211 \
  --query backend/examples/concept-query.json
```

The date in this identifier is an example, not a requirement for source vintage. Edit the query file for the desired concept and use a fresh identifier for each publication. `run_local.py` reads `.env`; a separate exporter invocation requires its connection settings in the environment.

PostGIS stores immutable spatial snapshots, H3 geometry, model metadata and precomputed prediction batches when published. Redis caches tile responses. The dashboard's integrated evidence and model weights remain file artifacts, while accounts and saved workspaces remain in SQLite. Source/model provenance checks prevent obsolete published surfaces from being treated as current; concepts without a matching surface use the existing GeoJSON path.

## Health and Deployment

- `/health/live` checks the spatial HTTP process.
- `/health/ready` additionally requires the database schema and a published spatial snapshot.
- `/healthz` and `/readyz` belong to the mounted Flask application and have separate application-level responsibilities.

Local Compose is not a production deployment. Public hosting requires HTTPS, stable secrets, configured identity providers, persistent storage, tested backups and monitoring. See [architecture](../docs/ARCHITECTURE.md), [models and data](../docs/MODELS_AND_DATA.md), and the [dashboard deployment guide](../demo/RELEASE.md).
