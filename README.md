# Groundwork NYC

**Restaurant location analysis for aspiring entrepreneurs in New York City.**

Groundwork NYC combines the various data on public neighborhood data, restaurant competition, property context, menu costing and operating scenarios into one application to assist aspiring entrepreneurs in selecting the optimal location for their establishment. 

With Groundwork NYC, operators can easily take a restaurant concept and get a list of locations, inspect the data and viability analytics behind each recommendation, and evaluate the costs and required clientele for profitability at each of the locations. 

Groundwork NYC is not meant to be the final decision on a location: upon finding a handful of desired locations, entrepreneurs can further research the location, visit it, and contact the property for further details before making a final decision. 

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

A downloaded source ZIP can be installed by extracting the complete branch, including `release_assets/`, and run the launcher from the project root.

To run a local instance of Groundwork NYC, first install a supported version of Python:  3.12 (recommended) or 3.14. 

```sh
git clone --branch finalized-groundwork-otis --single-branch https://github.com/RumiaKitinari/GroundworkNYC.git
cd GroundworkNYC
python3.12 start_groundwork.py
```

The launcher verifies and installs the bundled data and model, creates `.venv`, installs dependencies, and starts the dashboard at **http://127.0.0.1:5001**. 

To verify the successful instantiation of the database upon retrieving it, run the following script:

```sh
# Verify the installed release without starting a persistent server.
python3.12 start_groundwork.py --check
```

To change to another local port, run the following script:

```sh
# Use another port when 5001 is occupied.
python3.12 start_groundwork.py --port 5003
```

The complete runtime bundle is approximately 277 MiB compressed and 632 MiB installed. It includes integrated tables, model artifacts, a walking graph, local map tiles, recipe data and price references. 

The [runtime bundle guide](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/release_assets/README.md) describes its contents and attribution.

## Menu and Operating Scenarios

Menu Studio combines dish ideas, a searchable recipe library, ingredient costing, portion yields and target food-cost pricing. Operators can assemble a menu and take the per-guest basket into account when planning.

![Menu Studio with illustrative Italian dishes, entered prices and ingredient costs](docs/screenshots/menu.webp)

The economics workspace calculates revenue, costs, break-even guests and operating scenarios from user-entered assumptions and a baseline assumption of consumer-demand price-sensitivity. Optional inputs include staffing, delivery fees, payment processing, seating capacity and startup cash.

![Economics workspace showing operating assumptions, break-even guests and a revenue-and-cost chart](docs/screenshots/economics.webp)


## Technical Framework 

| Layer                      | Implementation                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| Interface                  | JavaScript, MapLibre GL JS, Chart.js, HTML and CSS                                              |
| Application                | Flask, validated JSON APIs and SQLite workspaces                                                |
| Identity                   | Firebase Authentication with server-side account validation                                     |
| Data                       | Versioned public-source ingestion, geographic joins, feature engineering and release validation |
| Ranking                    | XGBoost archive-persistence model combined with a price-free cuisine-gap score                  |
| Spatial services           | Optional FastAPI, PostgreSQL/PostGIS and Redis                                                  |
| Advisor (Work-In-Progress) | Deterministic evidence and scenario tools; optional constrained local Ollama wording            |

## Models and Evidence

The expanded dataset contains **2,327 census tracts and 249 columns**. The selected model uses **50 inputs**, not every master-table column. The default research ranking combines archive-persistence percentiles and cuisine-gap scores with fixed **60/40 weights**. 

The original neighborhood-grouped evaluation obtained a **C-index of 0.5592**, with a conditional 95% neighborhood-bootstrap interval of **[0.5435, 0.5729]**. This measures archive persistence (continued safety-inspection records in NYC’s DOHMH records), which is a proxy for restaurant opening and closure. Evaluation limitations, feature timing and the distinction between area scores and property matches are documented in the [models and data guide](docs/MODELS_AND_DATA.md).

Finally, property inventory leverages synthetic scenarios for property listings (for demo purposes), with synthesized locations and monthly-rent rates created based on source-reported leads and registry research records. Real properties’ availability, prices, and lease terms require validation with the related leasing agencies. 

The calculated Ground Score supports a relative location screening; it is not intended to estimate a restaurant's true likelihood of survival or profitability.

## Additional Documentation

- [Architecture and development](docs/ARCHITECTURE.md): Request flow, storage, code organization, tests and optional spatial services.
- [Models and data](docs/MODELS_AND_DATA.md): Ranking logic, evaluation, source provenance, refresh workflow and limitations.
- [Deployment](demo/RELEASE.md): HTTPS configuration, persistent storage, provider setup and backups.
- [Privacy Policy](PRIVACY_POLICY.md): Privacy policy for this application

## Team

Otis Murray, Atharv Madne, Jashkaran Singh, Jason Zheng, Joseph Easterday and Mayank Futnani Arupula.
