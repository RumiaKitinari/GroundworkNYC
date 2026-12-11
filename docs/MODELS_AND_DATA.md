# Models and Data

Groundwork combines public-source geographic evidence with a two-stage relative-ranking workflow. Location scores, property matches, customer access and financial scenarios answer different questions and retain separate definitions. Model and runtime details refer to the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis).

## Two-Stage Ranking

### Archive Persistence

The selected baseline is a native XGBoost accelerated failure-time model with 50 inputs and a three-year horizon. Features cover demographic, employment, mobility, built-environment and restaurant-context measures, alongside reference assumptions such as opening year and independent-restaurant status. Native weights, feature order, metadata and source hashes are checked before inference.

Inspection histories provide approximate disappearance intervals and right-censored observations. Disappearance from an archive is not verified permanent closure, and continued appearance does not prove uninterrupted operation. The output is therefore an archive-persistence estimate rather than a calibrated business-success probability.

### Cuisine Gap

The second stage compares cuisine-weighted restaurant supply in a resolution-9 H3 cell and its first ring with supply in rings two through four. A cuisine-similarity matrix represents related categories. The local calculation weights first-ring contributions at 0.25; broader supply provides market context. Missing broader activity produces a zero gap rather than treating every empty area as an opportunity.

This adapted competition-gap method is the project's Huff component. It is not a fitted classical Huff customer-choice probability or a direct measurement of customer demand.

### Combined Score

```text
Area score = 100 * (0.60 * archive-persistence percentile + 0.40 * cuisine gap)
```

The selected baseline retains fixed 60/40 weights. Guest spend does not enter this formula. Missing components can use disclosed reference estimates with their source, scope and sample size; missing values are not silently replaced with zero.

Borough and property requirements constrain eligible results. Property match ordering can also include space/format and budget-fit rules, so a property's match score is not identical to its inherited tract score. Explicit screening mode uses a separate concept-dependent index. Walking-network customer access is also separate and can be selected as an alternative ordering.

## Evaluation

The original neighborhood-grouped cross-validation cohort contains **18,860 records across 218 neighborhoods**, including **4,534 archive-disappearance intervals** and **14,326 right-censored observations**.

| Measure | Original 50-input baseline |
| --- | --- |
| Concordance index | 0.5592 |
| Conditional 95% neighborhood-bootstrap interval | 0.5435-0.5729 |
| Whole-neighborhood bootstrap resamples | 10,000 |
| Chance concordance benchmark | 0.5000 |

The reported metric samples 300,000 ordered pairs and retains 32,777 comparable pairs, giving half credit to tied predictions. Bootstrap intervals hold the saved out-of-fold predictions and comparable-pair set fixed. The original evaluation folds also controlled early stopping; the interval does not include retraining, prior model-selection uncertainty or archive-label error. Recent contextual features attached to older records limit temporal interpretation.

A separate nested comparison evaluated full-feature and training-selected reduced procedures. It did not establish an overall advantage from reduction. Reduced and reweighted supplied models remain experimental; the original full baseline is selected. Technical acceptance establishes implementation consistency for the capstone, not independently validated restaurant-survival prediction.

The [model verification record](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/docs/MODEL_BASE_CASES_2026-12-02.md) and [technical release metadata](https://github.com/RumiaKitinari/GroundworkNYC/blob/finalized-groundwork-otis/docs/MODEL_APPROVAL_2026-12-07.json) document artifact identity, candidate decisions and acceptance scope. Local original-figure analysis is retained under `outputs/model_significance_2026-12-08/`; its files are not assumed to be present in every checkout.

## Source Data

The expanded master contains **2,327 census tracts and 249 columns**, including identifiers, engineered measures and coverage indicators. Only the selected model's defined feature schema enters native inference.

| Source family | Context |
| --- | --- |
| ACS and LODES | Population, income, households, commuting and employment |
| DOHMH, OSM and licensing/place records | Restaurant inventory, cuisine, business context and evidence-review leads |
| PLUTO and storefront statistics | Land use, building context, reported vacancies and historical rent measures |
| EPA, MTA, DOT, TLC and Citi Bike | Built environment, transit and observed mobility proxies |
| Permitted events and NOAA | Event and weather context at their available geographic and temporal scales |

GEOIDs connect tract records. Point sources use geographic assignment, while incompatible boundaries require explicit aggregation or crosswalks. Examples include population/overlap-weighted EPA measures and area-allocated TLC activity. Rent estimates can use nearby observed tracts with inverse-distance weighting of log rents. Allocated and imputed values remain estimates, not new observations.

Source vintages vary across releases. Earlier project inputs include August Citi Bike, May TLC and Geofabrik OSM; later releases use different snapshots or publishers. Mobile food vending violations were retained for reference, not integrated as model predictors. The installed release's `source_catalog.csv`, dictionary and manifests identify its actual inputs.

## Release Workflow

```text
Publisher API or download
    -> Versioned raw snapshot and checksums
    -> Source-specific cleaning and geographic joins
    -> Integrated tables and master features
    -> Structural validation and applicable score audits
    -> Published release and active pointer
```

`demo/download_sources.py` retrieves registered sources. `demo/refresh_integrated.py` builds and validates releases; publication is explicit. `demo/maintain_data.py` checks source cadences and produces a run report and training inventory. Failed validation preserves the active release. SAMPLE files remain reference-only. A source refresh does not retrain or replace the frozen native model.

The standard launcher uses a checksum-verified bundled snapshot for reproducible setup. An independently maintained local installation can have a newer release. These states should not be described as identical without checking their manifests.

## Properties, Recipes and Responsible Use

Property inventory distinguishes **synthetic scenarios**, **source-reported opportunities** and **registry research records**. The synthetic inventory contains 1,000 modeled spaces and does not train the survival model. A publisher check or vacancy filing does not independently confirm availability, approved restaurant use, asking terms or building condition. Authorized partner imports require provenance and display rights.

Menu Studio uses an attributed Wikibooks recipe snapshot and optional BLS U.S. retail ingredient references. Benchmarks are not NYC supplier quotes. Unit compatibility and incomplete costs remain explicit; recipes, editorial dish ideas and user-entered prices have different provenance.

Public data retain source attribution and their applicable licenses. OSM-derived assets retain ODbL notices; recipe content retains its own contributor and CC BY-SA attribution. Account databases, credentials, personal workspaces and unreviewed raw data are not repository documentation assets. Financial outputs remain conditional on entered assumptions, and no combined score establishes profitability or future restaurant success.
