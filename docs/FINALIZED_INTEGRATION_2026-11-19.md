# Finalized local integration — November 19, 2026

Working checkout: `/Users/otismurray/Desktop/GroundWork`.
The previous chat path, `/Users/otismurray/Desktop/DS 440`, no longer exists.
Final integration branch: `finalized/jas-integrated-2026-11-19`.

The [December 2 model hardening record](MODEL_BASE_CASES_2026-12-02.md) covers the later case-handling work and current release.

## Source decisions

Ran `git fetch --all --prune` against
[GroundworkNYC](https://github.com/RumiaKitinari/GroundworkNYC), inspected all ten
GitHub branch tips, compared their histories and changes, and reviewed the recent
pull requests. Jas's latest published frontend is `ui-concept-polish` at
`a72f1e4`, merged into `main` at `d6f4975` through
[PR #7](https://github.com/RumiaKitinari/GroundworkNYC/pull/7).

The agreed frontend requirement is **Jas's design with the added local tools and
Joseph's Advisor retained**. It is not a byte-for-byte copy of Jas's branch.
The product navigation, typography, colors, brief presentation, analytical pages,
and responsive layout retain Jas's foundation.

| GitHub branch | Fetched tip | Disposition |
| --- | --- | --- |
| `main` | `d6f4975` | Included in existing local history; local `main` also fast-forwarded to this tip. |
| `ui-concept-polish` | `a72f1e4` | Jas's latest frontend; already included through `main`. |
| `otis-week-10` | `7890cbb` | Included, with the newer local two-stage model integration retained. |
| `ai-site-advisor` | `23abc9e` | Merged both Advisor commits, including neighborhood research, reversible scenario previews and Decision Lab. |
| `codex/customer-access-features` | `6a7c4bd` | Already an ancestor of the local application. |
| `ADM6112-complete-v1` | `40e0c0d` | Already an ancestor of the local application. |
| `joey-backend-code` | `85ffc45` | Older standalone backend proposal. Its backend was integrated and extended by later local/main work; do not replace the current application with its older preview. |
| `groundwork-flask-demo-no-data-20260922-204438` | `fc332cf` | Legacy demo setup documentation; current setup is documented in README and `demo/OTIS_LOCAL_SETUP.md`. No newer product behavior. |
| `gh-pages` | `bf8600a` | Separate static research publication; keep separate from Flask application source. |
| `3D-visualization` | `df4d18c` | Legacy experimental scripts; its requirements contain unresolved merge markers and obsolete Django dependencies. Excluded from the finalized app. Current map already supports 3D inspection. |

Only the Advisor tip advanced in this fetch. Other branches were inspected rather
than merged indiscriminately. No GitHub push, PR merge, or production deployment
was performed.

## Local work preserved

Before any integration, created and verified a full Git bundle, binary working-tree
and index patches, and an archive of all untracked files at:

`/Users/otismurray/Desktop/GroundWork/.local-backups/20261119-121140`

The original local branch remains `otis-week-10` at `d5e68f9`; its ten local commits
are ancestors of the finalized branch. Its uncommitted application improvements
were saved as commit `e69fe00` on the finalized branch before the Advisor merge.
The existing November 11 stash was retained.

Preserved the menu library, recipe attribution and price benchmarks, menu costing,
operating details and economics changes, workspace validation, overview summary,
brief keyword interpretation, borough outlines, map navigation, local accounts,
and guest workspaces. Unrelated proposal/presentation files and `data/.gitignore`
remain untracked. Ignored datasets, private environment files, account databases,
and model pointers were not replaced or uploaded.

## Integration behavior

Resolved shared changes in `app.py`, `dashboard.js`, `dashboard.css`,
`survival_inference.py`, and `index.html`.

- Dashboard, Advisor and Decision Lab use the same ranker and data package.
- The archive-disappearance proxy and price-independent cuisine gap retain the
  existing 60/40 weighting and property-budget filtering.
- A missing requested research artifact returns unavailable results; it does not
  silently substitute a screening ranking in the Advisor or dashboard snapshot.
- Advisor scenario evaluation reuses historical predictions within its request.
- Menu-library initialization participates in Advisor sample-to-live startup once.
- Retained newer local brief/menu/planning scripts and refreshed affected asset
  query versions.

No model was retrained or promoted to validated business-survival prediction.

## Verification

Before integration: 374 demo Python tests and 53 frontend tests passed.
After integration:

- `pytest -q demo --disable-warnings --maxfail=3`: **503 passed**.
- `pytest -q backend/tests --disable-warnings`: **39 passed, 2 skipped**.
  The two PostGIS integration checks require a disposable database and were not
  verified locally.
- `node --test backend/tests/frontend_*.test.cjs`: **60 passed**.
- Backend Ruff, JavaScript syntax, Python compilation and Git whitespace checks
  passed.
- Added integration regressions for Advisor/dashboard price-independent ranking
  agreement and failure when the requested research gap is missing.
- Chrome smoke checks: guest entry and brief submission; all eleven secondary
  views; menu, economics and business planning; live Advisor answer; sample site
  brief; dark theme; 390px and 320px layouts. No JavaScript page errors, failed
  local HTTP responses, or checked page-width overflow.
- Live Decision Lab returned six comparable research scenarios and explicitly
  disclosed that guest spend/trading period do not enter the active score.

Browser screenshots, result JSON and test logs are retained under the backup's
`verification` directory. Tests ran with the existing local Python 3.14.2 and
installed Node environment. These are local functional checks, not production
capacity or model-outcome validation.

## Run

From the working checkout:

```bash
.venv/bin/python -m flask --app demo/app.py run --host 127.0.0.1 --port 5002 --no-reload
```

The integrated preview uses <http://127.0.0.1:5002>. The later [performance pass](PERFORMANCE_RESULTS_2026-11-19.md) restarted the local processes on ports 5001 and 5002 to load the updated Python code.

See [the optimization review](OPTIMIZATION_REVIEW_2026-11-19.md) for the next work.
