# Dashboard Application

The Flask application serves Groundwork's location search, market analysis, property comparisons, menu planning, economics, reports and Advisor tools. JavaScript renders maps with MapLibre GL JS and charts with Chart.js. SQLite stores account workspaces; guest state remains in browser storage.

## Run

From the repository root of the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis), install and start the complete bundled application:

```sh
python3.12 start_groundwork.py
```

Python 3.12 or 3.14 is required. On Windows, use `py -3.12 start_groundwork.py`. The launcher installs dependencies and verified runtime assets, then serves **http://127.0.0.1:5001**. Continue as a guest and create a restaurant brief. Use `--check` to verify the installation or `--port 5003` to choose another port.

The standard launcher does not require Docker, PostgreSQL or a separate private data download. Firebase account services, external map providers and optional Ollama wording have their own configuration requirements.

## Main Components

- `app.py`: Request validation, application APIs and workspace integration.
- `templates/` and `static/`: Page structure, styles, navigation and client behavior.
- `survival_inference.py`, `atharv_model.py` and `atharv_features.py`: Checked research-model connection and native inference.
- `scoring.py` and `evidence_policy.py`: Separate screening indices and evidence rules.
- `menu_data.py`, `menu_planning.py`, `economics.py` and `financials.py`: Recipe, menu and operating calculations.
- `advisor_chat.py`, `site_advisor.py` and `decision_lab.py`: Evidence-based dialogue and scenarios.

## Documentation

- [Project overview and screenshots](../README.md)
- [Architecture and development](../docs/ARCHITECTURE.md)
- [Models and data](../docs/MODELS_AND_DATA.md)
- [Production configuration and backups](RELEASE.md)
- [Advisor configuration](SITE_ADVISOR.md)

The default research mode uses the selected archive-persistence model and price-free cuisine gap. Screening and customer-access calculations are separate. Scores are relative assessments, synthetic spaces are demonstration records, and operating charts depend on entered assumptions.
