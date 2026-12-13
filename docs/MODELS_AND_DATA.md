# Models and Data

Groundwork utilizes publicly-available geographic data to conduct a two-stage relative-ranking workflow. 

Location scores, property matches, customer access and financial scenarios answer different questions and retain separate definitions. 

Model and runtime details refer to the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis).

## Two-Stage Ranking

### 1. Archive Persistence

The selected baseline is a native XGBoost accelerated failure-time model with 50 inputs and a three-year horizon. 

**Features:** Demographic, employment, mobility, built-environment and restaurant-context measures, alongside reference assumptions such as opening year and independent-restaurant status. 

- Native weights, feature order, metadata and source hashes are checked before inference.
- Inspection histories provide approximate disappearance intervals and right-censored observations. 
- Disappearance from an archive is not verified permanent closure. Conversely, continued appearance does not prove uninterrupted operation. 

### 2. Cuisine Gap

The second stage, which leverages the Huff customer-visitation model, compares cuisine-weighted restaurant supply in a resolution-9 H3 cell and its first ring with supply in rings two through four. 

A cuisine-similarity matrix correlates categories. The local calculation weights first-ring contributions at 0.25; broader supply provides market context. 

Notably, to avoid treating every empty area as a gap, missing broader activity produces a zero gap.

### 3. Combined Score

```text
Area score = 100 * (0.60 * archive-persistence percentile + 0.40 * cuisine gap)
```

The selected baseline utilizes a fixed 60/40 weighting. 

To account for missing components, disclosed reference estimates are leveraged with their source, scope and sample size; missing values are not replaced with zero like for Cuisine Gap. 

## Evaluation

The original neighborhood-grouped cross-validation cohort contains **18,860 records across 218 neighborhoods**, including **4,534 archive-disappearance intervals** and **14,326 right-censored observations**.

| Measure | Original 50-input baseline |
| --- | --- |
| Concordance index | 0.5592 |
| Conditional 95% neighborhood-bootstrap interval | 0.5435-0.5729 |
| Whole-neighborhood bootstrap resamples | 10,000 |
| Chance concordance benchmark | 0.5000 |

The reported metric samples 300,000 ordered pairs and retains 32,777 comparable pairs, giving half credit to tied predictions. Bootstrap intervals hold the saved out-of-fold predictions and comparable-pair set fixed. 

The original evaluation folds also controlled early stopping; the interval does not include retraining, prior model-selection uncertainty or archive-label error. Recent contextual features attached to older records limit temporal interpretation.

A separate nested comparison evaluated full-feature and training-selected reduced procedures. It did not establish an overall advantage from reduction. Reduced and reweighted supplied models remain experimental; the original full baseline is selected. Technical acceptance establishes implementation consistency for the capstone, not independently validated restaurant-survival prediction.

The [model verification record](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/docs/MODEL_BASE_CASES_2026-12-02.md) and [technical release metadata](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/docs/MODEL_APPROVAL_2026-12-07.json) document artifact identity, candidate decisions and acceptance scope. Local original-figure analysis is retained under the output format: `outputs/model_significance_2026-12-08/`.

## Source Data

The expanded master contains **2,327 census tracts and 249 columns**, including identifiers, engineered measures and coverage indicators. Only the selected model's defined feature schema enters native inference.

| Source family | Context |
| --- | --- |
| ACS and LODES | Population, income, households, commuting and employment |
| DOHMH, OSM and licensing/place records | Restaurant inventory, cuisine, business context and evidence-review leads |
| PLUTO and storefront statistics | Land use, building context, reported vacancies and historical rent measures |
| EPA, MTA, DOT, TLC and Citi Bike | Built environment, transit and observed mobility proxies |
| Permitted events and NOAA | Event and weather context at their available geographic and temporal scales |

GEOIDs are used to link tract records for the combined/master dataset. Point sources use geographic assignment, while incompatible boundaries require explicit aggregation or crosswalks. 

Examples include population/overlap-weighted EPA measures and area-allocated TLC activity. 

## Release Workflow

```text
Publisher API or download
    -> Versioned raw snapshot and checksums
    -> Source-specific cleaning and geographic joins
    -> Integrated tables and master features
    -> Structural validation and applicable score audits
    -> Published release and active pointer
```

- `demo/download_sources.py` retrieves registered sources. 
- `demo/refresh_integrated.py` builds and validates releases.
- `demo/maintain_data.py` produces a run report which documents training and results.

The standard launcher uses a checksum-verified bundled snapshot for reproducible setup. An independently maintained local installation can have a newer release. A local setup therefore may not be identical to another release of this software; their manifests can be checked to verify version alignment.

## Properties, Recipes and Responsible Use

Property inventory distinguishes **synthetic scenarios**, **source-reported opportunities** and **registry research records**. The synthetic inventory contains 1,000 modeled spaces and does not train or affect the survival model (or combined model, for that matter).

To synthesize these properties, Menu Studio uses an attributed Wikibooks recipe snapshot and optional BLS U.S. retail ingredient references. Account databases, credentials, personal workspaces and unreviewed raw data are not repository documentation assets. Financial outputs remain conditional on entered assumptions, and no combined score establishes profitability or future restaurant success.
