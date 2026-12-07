# Finalized Groundwork — OTIS

This directory contains the complete runnable capstone snapshot for the
`finalized-groundwork-otis` branch. All seven archive parts are required; download
the whole branch ZIP or clone the branch. These are regular Git files, with no
Git LFS download or private data handoff required.

From the repository root, run `python3.12 start_groundwork.py`. Initial setup
installs Python dependencies from the internet, verifies every archive part and
payload file against `manifest.json`, and installs the snapshot under `data/`.
It starts the dashboard at http://127.0.0.1:5001. `--check` verifies the native
model, approval identity, missing-data cases, customer access, recipes, price
references, map geometry and local tiles without starting a persistent server.
Use `--port 5003` if another local app already uses port 5001.

The bundle contains 175 files: the December 7 integrated NYC release; Atharv's
original supplied code, saved model variants, input master, restaurant archive
inventory and experiment exports; the selected baseline bundle and configuration;
the walking network and map tiles; identified customer-access caches and source
inventory; synthetic property scenarios; public opportunity references; recipes,
price references, subway profiles and concept images. The selected baseline's
native artifact and author inputs retain their original hashes. No retraining,
reweighting or frontend design change is part of this packaging.

Accounts, saved personal workspaces, signing keys, `.env`, credentials, personal
documents, local backups and unrelated raw-data archives are excluded. Account
storage and signing keys are initialized locally. Guest mode supports the complete
planning workflow; account-provider services require the existing Firebase
project configuration and network access. PostGIS/Redis are optional separately
configured services, not prerequisites for the standalone dashboard.

The frozen 60/40 archive-proxy/cuisine-gap ranking remains a relative capstone
screening tool. Packaging does not change the technical approval scope or claim
calibrated business-survival accuracy. See `docs/MODEL_APPROVAL_2026-12-07.json`.

## Data attribution

The integrated snapshot retains its `source_catalog.csv`, data dictionary and
source provenance. Restaurant records describe public business inventory from
the author's NYC inspection archive; archive disappearance remains an imperfect
closure proxy. Public business contact fields are source records, not account
or user contact information. Synthetic spaces remain labeled as scenarios.

Map tiles and walking-network data are derived from OpenStreetMap contributors:
https://www.openstreetmap.org/copyright (ODbL 1.0). The original BBBike tile
README and attribution are included with the installed tiles. See also
https://opendatacommons.org/licenses/odbl/1-0/.

Recipes retain source URLs, Wikibooks contributor attribution, their original
snapshot and CC BY-SA 4.0 notices in `data/menu/wikibooks/README.md` and
`manifest.json`. Recipe data keeps its own license, independently of application
code. Retail ingredient references retain their original BLS observations and
hashes; they are not supplier quotes. See `demo/MENU_DATA_SOURCES.md`.

The author handoff is included as supplied for reproducibility. Only its baseline
is selected; reduced and reweighted experiment artifacts retain their original
experimental status.
