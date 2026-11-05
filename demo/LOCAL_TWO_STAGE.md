# Local Two-Stage Research Connection

The local dashboard now uses the evaluated four-feature XGBoost archive-proxy
artifact and the original H3 resolution-9 cuisine-gap table. This is an explicit
research connection, not a promotion to verified business-survival prediction.
The frontend layout and the original frozen report/model files are unchanged.

## Portable Main Release

`demo/model_assets/archive_proxy_v1/` contains the byte-identical model/audit and
aggregate inference inputs for teammates pulling main. Its checksummed runtime
configuration is selected when the private local configuration is absent.
Existing local configuration and environment overrides keep precedence; the
local v2 connection below remains selected on this machine. See the packaged
README for explicit selection, dependency installation and portable tests.
No private training rows, accounts or raw source archives are included.

## Runtime Contract

- Configuration: `data/output/otis_model/dashboard_model.json`.
- Current bundle: `data/output/local_two_stage/20261105_v2/bundle.json`.
- Model: `data/output/background_tests/20261101_locked_results_v1/dated_core_complete.json`.
- Model metadata, assessment lock, validation and metrics remain in that same
  frozen assessment folder. Their checksums are pinned in the connection bundle.
- Cuisine scores: `data/output/research_runs/20261027_archive_aft_v2/outputs/hex_cuisine_scores.csv`.
- Historical feature manifests: the existing 2023-04, 2023-12 and 2024-12 releases.
  Predictor values use the original log1p transform and historical availability
  rules. Current master values are not substituted for missing model predictors.
- Normal ranking is `100 * (0.6 * archive_proxy_percentile + 0.4 * cuisine_gap)`.
  Percentiles are computed over eligible tracts in the selected geography.
- Property eligibility still applies transaction, borough, budget and physical
  requirements. Properties inherit their tract's two-stage score. Modeled space
  and budget-fit values remain contextual but do not override this primary order.
  Exact-score ties are resolved by property identifier, not guest price or rent.
- Guest-check price does not enter either stage or the default ranking. The
  optional customer-access view and financial planning retain their separate
  price inputs. Selecting customer-access sorting explicitly changes the sort.
- With no supported specific cuisine surface, the app uses a clearly identified
  all-restaurant density gap, not an invented cuisine or price-dependent general
  fit. That surface is derived from raw counts in the original gap export using
  the original local/ring/95th-percentile rules. The requested cuisine remains
  recorded and `cuisine_scope` identifies the fallback.

The existing verified-lifespan adapter and legacy tract-export safeguards were
not weakened. `research_pipeline.py` is a separate, opt-in native-JSON adapter.
The frozen model's `production_allowed: false` flags remain false; API results
retain `local_research_only: true` and `verified_business_survival: false`.
Invalid native checksums, missing score files, or incomplete model connection
produce an explicit unavailable response rather than silently becoming screening
recommendations under a two-stage label.

## What To Check

`GET /api/models/survival` reports an available `audited_archive_proxy_aft` source.
`GET /api/dashboard?cuisine=korean` reports `ranking_mode: survival_cuisine_gap`
and both ranking components. Its map/list properties inherit the same scores.
Location-score and cuisine-gap hex surfaces use model components; other feature
surfaces remain separately labeled contextual indicators. Hex display values are
area-weighted tract summaries, not independent storefront predictions.

The default local server is started with:

```sh
PYTHONPATH=demo:codes .venv/bin/python -m flask --app demo/app.py run --host 127.0.0.1 --port 5001 --no-reload
```

The existing model's approximately 0.545 assessment concordance is unchanged.
No model was retrained, no closure labels were changed, and no original research
approval flags were rewritten. Previously captured report screenshots continue
to represent the earlier screening app; new connection screenshots are saved in
the local bundle directory rather than silently replacing those report artifacts.

## Reproduce And Validate

On a checkout containing the frozen local artifacts, build into a new directory
and staging config. The connector refuses to overwrite a prior bundle/config:

```sh
PYTHONPATH=demo:codes .venv/bin/python demo/connect_research_pipeline.py \
  --assessment-run data/output/background_tests/20261101_locked_results_v1 \
  --cuisine-scores data/output/research_runs/20261027_archive_aft_v2/outputs/hex_cuisine_scores.csv \
  --output data/output/local_two_stage/NEW_RUN/bundle.json \
  --config data/output/local_two_stage/NEW_RUN/dashboard_model.json
```

Review the validated staging config before selecting it with
`GROUNDWORK_SURVIVAL_CONFIG`. No Git push or external deployment is performed by
the connector. The default local config was explicitly selected for this task.

```sh
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=demo:codes .venv/bin/python -m unittest discover -s demo -p 'test_*.py' -q
```

`test_research_pipeline.py` exercises real-artifact inference, exact component
arithmetic, historical provenance, guest-price invariance, property ordering,
borough/budget filters, generic-cuisine scope, model heatmap invariance, checksum
failures and missing artifacts. The saved browser check uses a fresh guest
session and real APIs, verifies map/list/selected-property identity, checks the
proxy label, and captures desktop/mobile views without mocking model responses.
