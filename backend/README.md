# Spatial Backend

The optional spatial backend adds FastAPI endpoints, PostGIS spatial storage and Redis tile caching to the dashboard created using Flask. The OpenAPI documentation is available at `/docs`. 

The [standard dashboard launcher](../README.md#run-locally) does not require these services. Use this configuration for database-backed spatial publication and vector-tile delivery.

## Local Setup

Use a checkout of the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis) for the commands below. 

First, install the bundled application assets and the additional backend dependencies from its repository root:

```sh
python3.12 start_groundwork.py --setup-only
.venv/bin/python -m pip install -r backend/requirements-dashboard.txt
```

Second, create a private `.env` from `.env.example`. 

Then, replace placeholder secrets with separate generated values. 
1. Supply `POSTGRES_PASSWORD` and `GROUNDWORK_SECRET_KEY`; an explicit `DATABASE_URL` can replace the Compose database connection settings. 
2. Be careful to **not commit `.env` or credentials**.

```sh
docker compose up -d db redis migrate
.venv/bin/python run_local.py --check
.venv/bin/python run_local.py --port 5003
```

Finally, open **http://127.0.0.1:5003** for the combined dashboard and **http://127.0.0.1:5003/docs** for its spatial API documentation. 

## Spatial Rendering

Spatial layers are computed offline. 

To compute spatial layers, set `DATABASE_URL` in the exporter process, then publish a concept query using a new snapshot identifier as such:

```sh
PYTHONPATH=backend .venv/bin/python -m groundwork_backend.cli export-screening \
  --snapshot screening_example_20261211 \
  --query backend/examples/concept-query.json
```

It is recommended that you edit the query file for the desired concept— specifically, modify the identifier (e.g., 20261211) and use the correct chronological identifier for each publication. 

PostGIS stores immutable spatial snapshots, H3 geometry, model metadata and precomputed prediction batches when published. Redis is used to cache tile responses for easy user manipulation.

## Health and Deployment

- `/health/live` checks the spatial HTTP process.
- `/health/ready` additionally requires the database schema and a published spatial snapshot.
- `/healthz` and `/readyz` belong to the mounted Flask application and have separate application-level responsibilities.

This Local Compose is not a production deployment. Further implementations for public hosting include HTTPS, stable secrets, configured identity providers, persistent storage, tested backups and monitoring. See [architecture](../docs/ARCHITECTURE.md), [models and data](../docs/MODELS_AND_DATA.md), and the [dashboard deployment guide](../demo/RELEASE.md).
