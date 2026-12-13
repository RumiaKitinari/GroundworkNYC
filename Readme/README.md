# Research Pipeline

Groundwork NYC's research code evaluates restaurant gap via a model evaluation given restaurant labels, cuisine-similarity inputs, H3 competition surfaces, archive-observation intervals. 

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

Paths and commands can be found in: [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis). 

To verify the pipeline’s successful instantiation, run the following script:

```sh
.venv/bin/python codes/run_all.py --list
```

The Ground Score (restaurant gap) model is sourced from the supplied 50-input native archive-persistence baseline. 

The model is synthesized by running the `train_*` scripts. But reproducing an evaluation requires its original inputs, source dates, split definitions, settings and artifact hashes— running the pipeline means installing the newest versions of the data, not the historical information.

Further information on the 60/40 ranking and other model details can be found in: [models and data guide](../docs/MODELS_AND_DATA.md) 

To reproduce the model, users can refer to: the [verification record](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/docs/MODEL_BASE_CASES_2026-12-02.md) 
