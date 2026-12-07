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

Use Python 3.11. From the repository root:

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install -r demo/requirements-production.txt
.venv/bin/python -m flask --app demo/app.py run --host 127.0.0.1 --port 5001 --no-reload
```

Open [Groundwork on localhost](http://localhost:5001). For a first look without the team dataset, open the [published Site Advisor sample](http://localhost:5001/?advisor=sample) and continue as a guest.

For the full dashboard, place the integrated release at `data/integrated/current` or set `GROUNDWORK_DATA_DIR` to its directory before starting Flask. The Streets map also uses the local NYC tile package. Aerial imagery and 3D styles require network access. See the [data setup guide](demo/OTIS_LOCAL_SETUP.md) for the expected files.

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

The December 7 local model release uses Atharv's supplied native baseline with the
fixed 60/40 archive-proxy/cuisine-gap rule and labeled missing-data estimates.
See the [model verification and release record](docs/MODEL_BASE_CASES_2026-12-02.md)
and [technical approval](docs/MODEL_APPROVAL_2026-12-07.json). The private handoff
and checked local model configuration are required to reproduce that exact
release; the packaged historical prototype remains a separately identified fallback.
