# Research Model Connection: November 5

This release connects the existing evaluated four-predictor XGBoost artifact to
the dashboard's original price-independent H3 cuisine-gap scores. It replaces
the unconnected screening fallback on a fresh checkout, not the frontend design.

- Stage one: dated population density, median household income, job density and
  EPA walkability; log1p transformation and original historical missingness rules.
- Stage two: original H3 resolution-9 cuisine-density/gap scores, no guest price.
- Ranking: 60% archive-proxy percentile and 40% cuisine gap. Properties inherit
  their tract's score. Budget and property requirements remain separate filters.
- Unsupported cuisine surfaces use explicitly labeled all-restaurant density.
- The assessment concordance remains 0.5451, with conditional interval
  [0.4874, 0.5837]. This is an archive-disappearance research proxy, not validated
  permanent-closure prediction. No retraining or accuracy improvement is claimed.

## Pull And Run

Keep your existing integrated data, synthetic inventory and account storage.
No private account, business-level training or closure-evidence records are
included here. The CSVs in this directory contain public tract aggregates or
aggregate hex/cuisine scores. The original frozen audit includes historical
source-path strings for provenance; those paths are not runtime dependencies.

```sh
git pull --ff-only origin main
.venv/bin/python -m pip install -r demo/requirements-research.txt
.venv/bin/python -m flask --app demo/app.py run --host 127.0.0.1 --port 5001 --no-reload
```

Restart any already-running Flask process after pulling. Existing private local
configuration at `data/output/otis_model/dashboard_model.json` takes precedence.
An existing `GROUNDWORK_SURVIVAL_CONFIG` environment override also stays intact.
To select this release explicitly, set:

```sh
export GROUNDWORK_SURVIVAL_CONFIG="$PWD/demo/model_assets/archive_proxy_v1/dashboard_model.json"
```

`/api/models/survival` should return `source_type: audited_archive_proxy_aft`
and `ranking_mode: survival_cuisine_gap`. A corrupt or missing configured model
returns an explicit unavailable response, not disguised screening predictions.
Model labels and score formatting are the only dashboard JavaScript changes;
there are no template, CSS, navigation, login, briefing or map-style changes.

## Provenance And Validation

`release_manifest.json` pins every copied source, the bundle and its runtime
configuration. Original model, audit and aggregate input bytes are unchanged.
This package does not override the frozen model's `production_allowed: false`.
The research-only API flags and unverified-survival disclosure remain explicit.

The portable checks need no private application data:

```sh
PYTHONPATH=demo:codes .venv/bin/python -m unittest demo/test_packaged_research_pipeline.py -v
```

Full integration tests additionally require the installed tract/property data:

```sh
PYTHONPATH=demo:codes .venv/bin/python -m unittest discover -s demo -p 'test_*.py' -q
```

See `demo/LOCAL_TWO_STAGE.md` for the inference contract and local browser checks.
