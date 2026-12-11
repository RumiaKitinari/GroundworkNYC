# Groundwork NYC

**Restaurant location analysis and business planning for New York City.**

Groundwork NYC brings public neighborhood data, restaurant competition, property context, menu costing and operating scenarios into one application. Operators can move from a restaurant concept to a location shortlist, inspect the evidence behind each recommendation, and evaluate the costs of opening there.

![Location search with an interactive NYC map, ranked property scenarios and selected-location details](docs/screenshots/explore.webp)

## Product

- **Explore:** Search across all five boroughs or focus on one borough. Compare ranked areas and property scenarios, inspect heatmaps, and switch between street, aerial and 3D map views.
- **Analyze:** Review population, employment, income, transit, walking access, cuisine composition and source coverage for a selected location.
- **Compare:** Save locations and examine their scores, constraints and supporting evidence side by side.
- **Plan:** Build a menu, calculate ingredient costs, test prices, and evaluate operating expenses, capacity, break-even volume and cash scenarios.
- **Report and Advisor:** Export a location brief, ask supported questions about the available evidence, and compare alternative scenarios.

![Market Profile showing the selected area's relative score, comparison distribution and contributing factors](docs/screenshots/market.webp)

## Run Locally

The complete runnable distribution is on the [`finalized-groundwork-otis` branch](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis). Use that branch for the installation, models and planning tools described below.

**Requirements:** Python 3.12 (recommended) or 3.14, and internet access for initial dependency installation. Docker and PostgreSQL are not required for the standard dashboard.

```sh
git clone --branch finalized-groundwork-otis --single-branch https://github.com/RumiaKitinari/GroundworkNYC.git
cd GroundworkNYC
python3.12 start_groundwork.py
```

A downloaded source ZIP also works: extract the complete branch, including `release_assets/`, and run the launcher from the project root. On Windows, use `py -3.12 start_groundwork.py`.

The launcher verifies and installs the bundled data and model, creates `.venv`, installs dependencies, and starts the dashboard at **http://127.0.0.1:5001**. Select **Continue as guest** and create a restaurant brief to begin. Guest work is stored in the browser; account services require the configured Firebase provider.

```sh
# Verify the installed release without starting a persistent server.
python3.12 start_groundwork.py --check

# Use another port when 5001 is occupied.
python3.12 start_groundwork.py --port 5003
```

The complete runtime bundle is approximately 277 MiB compressed and 632 MiB installed. It includes integrated tables, model artifacts, a walking graph, local map tiles, recipe data and price references. Aerial imagery, external map styles and account-provider services require their respective network access and configuration. The [runtime bundle guide](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/release_assets/README.md) describes its contents and attribution.

## Menu and Operating Scenarios

Menu Studio combines dish ideas, a searchable recipe library, ingredient costing, portion yields and target food-cost pricing. Operators can assemble a menu and carry a per-guest basket into financial planning.

![Menu Studio with illustrative Italian dishes, entered prices and ingredient costs](docs/screenshots/menu.webp)

The economics workspace calculates revenue, costs, break-even guests and operating scenarios from user-entered assumptions. Optional inputs include staffing, delivery fees, payment processing, seating capacity and startup cash. These calculations are planning scenarios, not forecasts of local sales or customer demand.

![Economics workspace showing operating assumptions, break-even guests and a revenue-and-cost chart](docs/screenshots/economics.webp)

Screenshots show demonstration inputs. Synthetic spaces and illustrative menu prices are not verified listings or market-price recommendations.

## Technical Summary

| Layer | Implementation |
| --- | --- |
| Interface | JavaScript, MapLibre GL JS, Chart.js, HTML and CSS |
| Application | Flask, validated JSON APIs and SQLite workspaces |
| Identity | Firebase Authentication with server-side account validation |
| Data | Versioned public-source ingestion, geographic joins, feature engineering and release validation |
| Ranking | XGBoost archive-persistence model combined with a price-free cuisine-gap score |
| Spatial services | Optional FastAPI, PostgreSQL/PostGIS and Redis |
| Advisor | Deterministic evidence and scenario tools; optional constrained local Ollama wording |

## Models and Evidence

The expanded dataset contains **2,327 census tracts and 249 columns**. The selected model uses **50 inputs**, not every master-table column. The default research ranking combines archive-persistence percentiles and cuisine-gap scores with fixed **60/40 weights**. Separate screening and walking-access paths retain their own definitions.

The original neighborhood-grouped evaluation obtained a **C-index of 0.5592**, with a conditional 95% neighborhood-bootstrap interval of **[0.5435, 0.5729]**. This measures archive persistence, not independently verified permanent closure. Evaluation limitations, feature timing and the distinction between area scores and property matches are documented in the [models and data guide](docs/MODELS_AND_DATA.md).

Property inventory includes synthetic scenarios, source-reported leads and registry research records. Availability, permitted use, prices and lease terms require independent confirmation. Scores support relative location screening; they do not establish a restaurant's likelihood of success or profitability.

## Documentation

- [Architecture and development](docs/ARCHITECTURE.md): Request flow, storage, code organization, tests and optional spatial services.
- [Models and data](docs/MODELS_AND_DATA.md): Ranking logic, evaluation, source provenance, refresh workflow and limitations.
- [Deployment](demo/RELEASE.md): HTTPS configuration, persistent storage, provider setup and backups.

## Team

Otis Murray, Atharv Madne, Jashkaran Singh, Jason Zheng, Joseph Easterday and Mayank Futnani Arupula.
