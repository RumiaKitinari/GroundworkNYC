# Groundwork NYC

Groundwork NYC helps restaurant operators decide where to look for a space and what it would take to operate there. Start with a concept, cuisine and budget, compare New York City neighborhoods, then carry a shortlist into menu pricing and cash planning.

![Groundwork location search for an Italian bistro, with a map of spaces and the selected area's score](docs/screenshots/explore.webp)

## Explore and plan

- **Location search** ranks areas and property scenarios against the restaurant brief. Switch between streets, aerial imagery and 3D buildings, or use heatmaps to examine a single scoring metric.
- **Market Profile, Customer Access and Competition** explain the evidence behind a recommendation, including resident and worker characteristics, walking access and nearby restaurants. Save locations for side-by-side comparison.
- **Properties and planning** connect spaces to menu costs, guest spend, break-even volume and monthly cash balances. Save operating scenarios and export a location brief or planning tables.
- **Site Advisor and Decision Lab** answer neighborhood questions, compare scenarios and show how assumptions affect the results. The [Advisor guide](demo/SITE_ADVISOR.md) explains the published sample and live-data modes.

![Market Profile for a Tribeca tract showing its location score, comparison range and strongest factors](docs/screenshots/market.webp)

## Run locally

Download the **`finalized-groundwork-otis`** branch or clone it explicitly:

```sh
git clone --branch finalized-groundwork-otis --single-branch https://github.com/RumiaKitinari/GroundworkNYC.git
cd GroundworkNYC
python3.12 start_groundwork.py
```

For a downloaded ZIP, extract it and run `python3.12 start_groundwork.py` from its root. On Windows use `py -3.12 start_groundwork.py`. Use Python 3.12 (recommended) or 3.14, the verified runtime versions. Initial setup needs internet access to install Python dependencies.

The launcher verifies and installs the bundled model, full integrated NYC snapshot, walking graph, local map tiles, customer-access caches, recipes, price references, subway profiles and concept images. It creates `.venv` and starts the full dashboard at [localhost:5001](http://localhost:5001). Continue as a guest to use the tools without an account. Existing files that differ from the snapshot are preserved and reported.

To verify the installed release without starting the server:

```sh
python3.12 start_groundwork.py --check
```

The complete data bundle is about 277 MiB compressed and 632 MiB installed. No teammate's computer, private handoff link, PostGIS, Redis or Git installation is required for a source-ZIP launch. The optional spatial backend has its own [setup guide](backend/README.md). Aerial imagery, 3D styles and Firebase account services require internet access and their provider configuration. The [snapshot guide](release_assets/README.md) describes included files and attribution.

Create a restaurant brief to populate Explore. Guest work stays in the browser. Sign in to save concepts and plans to an account, or import guest work when prompted.

## Architecture

| Component | Responsibility |
| --- | --- |
| Flask and SQLite | Serve the dashboard and analysis endpoints, validate account sessions and store versioned workspaces. |
| MapLibre GL JS and Chart.js | Render the interactive map, market comparisons and planning charts. |
| Firebase Authentication | Handles email verification, recovery and Google sign-in. Flask checks Firebase identity and verification status before opening a workspace. Ownership follows the Firebase UID. |
| Optional spatial backend | FastAPI, PostGIS and Redis support spatial queries and cached tiles. See the [backend guide](backend/README.md). |

Google sign-in requires the Google provider to be enabled in the configured Firebase project. Users with a password account can link Google from Workspace Settings. The [release guide](demo/RELEASE.md) covers HTTPS deployment, persistent storage and backups.

## Interpreting the results

Scores are relative screening measures. They help narrow a search but do not predict sales or establish a restaurant’s likelihood of success. Property records include sourced leads and synthetic scenarios. Confirm availability, permitted use, pricing and lease terms independently. Financial projections depend on the operator’s inputs. See the [property data guide](demo/PROPERTY_DATA.md) for provenance and coverage.

The December 7 finalized model release uses Atharv's supplied native baseline with the
fixed 60/40 archive-proxy/cuisine-gap rule and labeled missing-data estimates.
See the [model verification and release record](docs/MODEL_BASE_CASES_2026-12-02.md)
and [technical approval](docs/MODEL_APPROVAL_2026-12-07.json). This branch includes
the saved models, original author inputs and checked configuration in the
verified runtime bundle. The launcher selects that approved native baseline;
the earlier packaged historical prototype remains separately identified.
