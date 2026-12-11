# Research Pipeline

Groundwork's research code builds restaurant labels, cuisine-similarity inputs, H3 competition surfaces, archive-observation intervals and model evaluations. The complete application is installed through the [project launcher](../README.md#run-locally); rebuilding research artifacts is not required to use the dashboard.

## Pipeline Components

| Script | Responsibility |
| --- | --- |
| `codes/label_cuisines.py` | Restaurant cuisine labels |
| `codes/cuisine_matrix.py` | Related-cuisine weights |
| `codes/make_heatmaps.py` | H3 cuisine supply and competition-gap surfaces |
| `codes/build_lifespans.py` | Archive-derived observation intervals and censoring |
| `codes/train_archive_aft.py` | Archive-proxy AFT research |
| `codes/train_survival.py` | Guarded temporal training with reviewed evidence and dated features |
| `codes/recommend.py` | Eligible-property ranking with model and feature provenance |
| `scripts/evaluate_atharv_experiments.py` | Supplied-model checks and nested procedure comparisons |

Paths and commands refer to the repository root of the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis). Inspect available orchestration stages without running them:

```sh
.venv/bin/python codes/run_all.py --list
```

The selected dashboard model is the supplied 50-input native archive-persistence baseline. The guarded temporal trainer is a separate research path, not an automatic reproduction of that supplied model. Reproducing an evaluation requires its original inputs, source dates, split definitions, settings and artifact hashes. Running a current-source pipeline does not reconstruct historical information availability.

The [models and data guide](../docs/MODELS_AND_DATA.md) describes the fixed 60/40 ranking, original evaluation and limitations. The [verification record](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/docs/MODEL_BASE_CASES_2026-12-02.md) contains detailed model-reproduction commands. The PDF in this directory is an earlier pipeline reference, not the current installation guide.
