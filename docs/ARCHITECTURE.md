# Architecture and Development

Groundwork separates the interactive dashboard from offline data processing and model evaluation. The standard runtime serves the full product through Flask. An optional FastAPI service adds database-backed spatial delivery without replacing the dashboard.

Implementation and commands refer to the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis).

## Application Flow

```text
Restaurant brief
    -> Input validation and active data release
    -> Eligible areas and selected ranking mode
    -> Property constraints and match ordering
    -> Map, comparison and evidence panels
    -> Menu, operating scenarios and reports
```

`demo/app.py` validates requests and coordinates ranking, properties, access, planning and saved workspaces. The browser renders the returned records rather than maintaining an independent copy of the ranking formula. Tract GEOIDs and property identifiers connect map selections, result rows and detail panels.

The standard launcher selects the bundled data release and model configuration. Direct application starts can use `GROUNDWORK_DATA_DIR` and `GROUNDWORK_SURVIVAL_CONFIG` to select installed artifacts. `GROUNDWORK_ASSESSMENT_MODE` selects `research` or `screening`; the application default is `research`. A missing required research bundle produces an unavailable assessment rather than a fabricated survival score.

## Code Organization

| Location | Responsibility |
| --- | --- |
| `start_groundwork.py`, `scripts/portable_release.py` | Runtime installation, checksums, dependencies and launch |
| `demo/app.py`, `demo/templates/`, `demo/static/` | Flask routes, page templates, navigation, maps and charts |
| `demo/survival_inference.py`, `demo/atharv_model.py`, `demo/atharv_features.py` | Model selection, native XGBoost inference and feature construction |
| `demo/scoring.py`, `demo/evidence_policy.py` | Separate concept-screening indices, coverage and evidence rules |
| `demo/customer_access_inference.py`, `codes/customer_access.py` | Customer-access bundles and walking-network scenarios |
| `demo/menu_data.py`, `demo/menu_planning.py` | Recipe discovery, ingredient references and portion costing |
| `demo/economics.py`, `demo/financials.py` | Operating scenarios and break-even calculations |
| `demo/advisor_chat.py`, `demo/site_advisor.py`, `demo/decision_lab.py` | Advisor requests, evidence briefs and scenario comparisons |
| `demo/download_sources.py`, `demo/refresh_integrated.py` | Source ingestion and validated integrated releases |
| `backend/groundwork_backend/`, `run_local.py` | Optional spatial APIs, vector tiles and combined runtime |

## Storage

| Store | Contents |
| --- | --- |
| `data/raw_sources/` | Versioned publisher downloads and manifests |
| `data/integrated/releases/` | Integrated CSV tables, geography, dictionaries and provenance |
| `data/integrated/current` | Active integrated release pointer for file-backed workflows |
| `data/output/` | Generated features, model configurations, evaluation artifacts and access bundles |
| `instance/accounts.sqlite3` | Account records and saved workspaces |
| Browser storage | Guest concepts and planning state |
| Local graph and MBTiles files | Walking network and map tiles |
| PostgreSQL/PostGIS, optional | Published spatial snapshots, H3 layers, model metadata and prediction batches |
| Redis, optional | Expendable spatial tile cache |

Firebase supplies configured identity services, including verification, recovery and Google sign-in. Flask validates identity and workspace ownership before granting account access. Starting the spatial backend does not migrate accounts into PostgreSQL. In-process caches can be rebuilt from release files and are not durable storage.

## Planning and Advisor

Menu Studio keeps recipe sources, entered prices and ingredient-cost calculations distinct. A target food-cost percentage converts an entered ingredient cost into a planning price; it does not estimate willingness to pay. Incomplete ingredient costs remain visible.

Operating calculations use explicit costs, guest spend, expected volume and capacity. A guest is one individual; party size supports per-check calculations. Seating, service duration, staffing, delivery and transaction fees can be included. Price-sensitivity curves depend on assumed response parameters rather than observed local sales.

Advisor chat routes supported intents to existing evidence and calculations. Scenario previews remain separate from applied settings. The published sample replays saved examples; live mode reads the installed release. Optional local Ollama polish selects among approved phrasings and cannot invent numerical evidence, alter rankings or produce sales forecasts. See the [Advisor reference](../demo/SITE_ADVISOR.md) for configuration and evaluation details.

## Verification

Run commands from the repository root after installing the standard runtime:

```sh
# Check the complete packaged runtime, model and installed assets.
python3.12 start_groundwork.py --check

# Run focused planning tests on macOS/Linux.
PYTHONPATH=demo .venv/bin/python -m pytest -q \
  demo/test_menu_planning.py demo/test_economics.py

# Run browser-state unit tests.
node --test backend/tests/frontend_*.test.cjs
```

Additional Python suites cover data transformations, model contracts, accounts, APIs and spatial publication. Browser harnesses in `demo/check_*browser*` exercise desktop/mobile workflows; they require their documented browser dependencies and a running application. PostGIS integration tests require a separate test database. Authentication tests using provider doubles do not certify live email delivery or production identity configuration.

## Optional Spatial Runtime

The [backend setup guide](../backend/README.md) describes the combined runtime. FastAPI mounts the existing Flask application and adds versioned spatial endpoints and OpenAPI documentation. PostGIS serves immutable spatial snapshots; Redis accelerates repeated tile requests. Unpublished concepts retain the GeoJSON path. Health checks distinguish a running HTTP process from spatial-data readiness.

Production deployment additionally requires HTTPS, stable secrets, configured identity providers, persistent account storage, tested backups and monitoring. The [deployment guide](../demo/RELEASE.md) covers the standalone dashboard configuration. Local launch and technical model checks are not evidence of public deployment.
