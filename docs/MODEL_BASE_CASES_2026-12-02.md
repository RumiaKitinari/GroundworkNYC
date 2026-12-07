# Model base cases, verification and release records

**Current release: December 7, 2026.** Atharv's supplied native baseline is now
connected and technically approved for the local capstone relative-ranking
release. Jas's December 6 frontend release is integrated. See the
[current approval record](MODEL_APPROVAL_2026-12-07.json). The December 2–4
entries below remain historical records; their pending-handoff status is resolved.

The default model keeps its existing rule:

`location_score = 100 × (0.60 × archive_proxy_percentile + 0.40 × cuisine_gap)`

Missing components now use the closest relevant available reference data, with
source, scope and sample size attached. The coefficients remain 60/40. The
original native model, frozen artifacts, price independence and budget filters
are preserved. The active author's native weights were not retrained. Additional
fold models were trained offline for evaluation; no artifact was promoted to
validated business-survival prediction.

## December 7 final technical release

The provided `survival_experiments.zip` has SHA-256
`21b7bb3b16110a3210ddf291f670f42725e440f7d3bba6dfdb3e0d9574de5532`.
All 44 original files were extracted with normalized Windows paths, checked for
unsafe paths/links and verified unchanged after testing. Private training data,
native weights, accounts and local configuration remain outside Git.

Jas's `fb6cdbb` release and `main` merge `d1f1ea6` are ancestors of integration
commit `6620753`. The integration retains local menu/recipe tools, operating
details, efficient asset/summary loading and missing-data safeguards. The new
Firebase account interface, workspace ownership, Google linking and account
recovery flows come from Jas's release. Authentication browser tests use a
disposable provider double; real provider credentials/deployment remain separate.

| Candidate | Technical decision | Basis |
| --- | --- | --- |
| Supplied full baseline, 50 native inputs | Selected and approved for this capstone ranking release | Preserves Atharv's original native model, 60/40 combination and reference assumptions. |
| Supplied reduced top-5, seven native inputs | Native outputs verified; remains experimental | The supplied metrics reuse selection folds. Fresh training-only selection did not demonstrate an overall advantage. |
| Supplied reduced top-8, ten native inputs | Native outputs verified; remains experimental | No basis to promote from the selection-biased supplied metric. |
| Reweighted full model | Supplied output/metadata audited; not selected | Retain the unchanged baseline; no income reweighting was requested. |
| Bronx shortlist minimum | Not enabled | This is an additional product-selection policy requiring a separate explicit choice. All five boroughs remain supported. |

### Reproduction and the date-parsing correction

All **1,000 listing scores and their exact ordering** were reproduced for each
of the baseline, top-5 and top-8 models: **3,000 matched listing predictions**,
with **0.0 difference** at the supplied export's two-decimal percentage precision.
The original native model and feature-order metadata are checksum-pinned.

The supplied baseline tract export differed for 22 of 2,327 tracts, by at most
0.007421 in its archive-proxy component. The cause was reproduced exactly:
single-format `pd.to_datetime(..., errors='coerce')` discarded **742 valid
timestamp-formatted closure dates**, causing some competitors to appear open.
Repeating that parsing matched all supplied tract outputs within `1e-7`.
The adapter explicitly parses mixed ISO date/date-time formats, matching the
supplied listing-inference interpretation and retaining all valid closures.
The corrected 22 tract values are recorded; the original archive/export is intact.
A dedicated regression ensures that a timestamp-formatted closure is not
resurrected as an active competitor. Invalid nonblank source dates fail closed.

### Experiment evaluation

The original supplied out-of-fold reports were reproduced from all four saved
OOF files, each containing 18,860 rows. A separate comparison used five outer
neighborhood folds, three inner folds, training-only feature importance and
correlation pruning, and inner-fold selection of boosting rounds. Outer test
labels were excluded from those decisions. A constant AFT comparator was fitted
only to each training fold. No supplied active native weights were changed.

![Nested neighborhood evaluation with conditional bootstrap intervals](figures/atharv_nested_comparison_2026-12-07.svg)

The full procedure's C-index was **0.5646**, versus **0.5593** for the nested
top-5 selection procedure. The matched difference was **-0.00528**, with a 95%
paired neighborhood-bootstrap interval of **[-0.01852, 0.00683]**. This provides
no demonstrated overall improvement from reduction. These are algorithm-level
cross-validation diagnostics on archive proxies, conditional on the fitted
predictions; the data were previously examined. They do not establish untouched
external validation, opening-date covariate validity or business-survival accuracy.
The newly selected five features can differ between folds; this result must not
be mislabeled as an independent test of the supplied fixed top-5 fitted artifact.

### Operational acceptance and scope

- **702 demo Python tests**, **83 research-code tests**, **41 backend tests**
  including both PostGIS tests in a removed disposable database, and **66 frontend
  Node tests** passed. Focused follow-up checks passed after the final metadata
  and Advisor disclosure edits.
- The **200-test model acceptance suite** and installed-data probes passed with
  `--require-atharv`; the gate now fails if only the prior four-feature model is
  connected. It also checks the approved model, source hashes, implementation,
  configuration and live data identity against the release record. A deliberate
  wrong-model-version check correctly failed without modifying active files.
- **92 ranking scenarios** passed: all 62 cuisine categories citywide, plus six
  representative concepts in every borough. Guest spend did not change model
  scores, and the exact 60/40 coefficients held throughout.
- All **2,243 eligible live tracts** return scores. **14** use labeled component
  estimates. Existing reference hierarchy, sample counts, no chained imputation,
  no arbitrary score without evidence, and user constraints are preserved.
- The model's current-context master and archive inventory are frozen from the
  author's handoff. Source vintages vary. `latest_snapshot` describes the archive,
  not a verified observation cutoff for every master covariate. Native inference
  retains independent-restaurant and reference-opening-year assumptions.
- Author listing parity uses actual supplied listing coordinates. Dashboard
  property rankings retain their disclosed inherited tract context and separate
  space-match index; they are not verified storefront survival predictions.
- Customer-access bundles were refreshed against the active master. Route reuse
  requires identical ordered identities/coordinates, network and routing
  settings, and a valid route checksum. Demographic values are recomputed from
  the new master. The stricter upstream stale-master guard remains enabled.
- Desktop/mobile account and full product journeys passed, including menu costs,
  planning, exports, persistence, guest import, recovery and deletion. Google
  sign-in/linking passed against the SDK/provider test double. Installed-data
  checks passed for an estimated-input area beyond the shortlist, source
  disclosure, refresh persistence, unknown places, dark mode and 390px/320px layouts.

Reproduce the native/experiment audit without changing active configuration:

```bash
.venv/bin/python scripts/evaluate_atharv_experiments.py \
  --handoff data/research_handoffs/atharv_20261207_21b7bb3b/survival_experiments \
  --configs data/output/atharv_final_20261207 \
  --output data/output/atharv_final_20261207/new_verification_run --nested

.venv/bin/python scripts/check_model_readiness.py --verify --require-atharv \
  --output /tmp/groundwork-final-readiness.json
```

The first command requires a new output directory and the supplied private
handoff. Read-only evidence is retained in
`data/output/atharv_final_20261207/validation_v2` and
`.local-backups/20261207`. The current implementation commit and exact source,
model, data and configuration fingerprints are recorded in the approval JSON
and local freeze manifest. No GitHub push or public deployment is implied by
this technical signoff. Existing research-only/scientific-production restrictions
remain truthful.

## Verified source state

All ten GitHub branches were fetched and reviewed on December 2. There were no
new branch tips or pull requests since the previous integration. `main`, Jas's
`ui-concept-polish`, and the latest `ai-site-advisor` remain included along with
the November local optimizations. Legacy experimental/static-publication branches
retain the dispositions in the November integration record.

At the December 2 review, Atharv's new code and notes had not been supplied or
found on a newer branch. Notes were received December 4; their comparison and
the required executable handoff are recorded below. The preserved rule is
verified against this checkout's existing implementation.

Working branch: `finalized/model-readiness-2026-12-04`.
Recoverable baseline: `backup/pre-model-hardening-2026-12-02` at `7ac8cec`.
Backup bundle: `/Users/otismurray/Desktop/GroundWork/.local-backups/20261202/before-model-hardening.bundle`.

The installed release checked here is `20261202T150500Z_91965be7`, with 2,243
eligible tract records. Its two eligible points outside the original gap
footprint now use explicit reference estimates. Across the other **2,241 fully
supported tracts**, comparison with the preceding implementation found **zero
changed scores** and a maximum score difference of **0.0**. The native model
version remains `archive-proxy-aft-c9190dac50bd`.

## How missing components are filled

1. Retain an available direct component unchanged.
2. For a missing component, choose the nearest usable references within the same
   neighborhood when at least three are available, otherwise the borough, then
   the installed city reference pool.
3. Use the median of up to twenty nearest direct references. When distance is
   unavailable, use the regional pool and explicitly report that proximity is
   unavailable. Reference identifiers may be abbreviated, with a truncation flag.
4. If only one or two references exist, return a very limited, provisional
   estimate with the sample size. Do not invent a confidence interval.
5. Never use an imputed component as the source for another imputation.
6. If neither direct data nor usable references exist, return relevant context,
   clarification or data-collection steps. Do not insert an arbitrary neutral
   number or silently switch to a different ranking formula.

A borrowed archive component comes from direct model outputs in reference areas.
It is not an observed business outcome or a prediction from the target area's
missing features. A borrowed gap stays within the selected supported cuisine
surface. Unsupported cuisine categories retain the existing, explicitly labeled
all-cuisine density fallback; the user's entered concept is retained.

Supported areas retain their existing percentile reference and scores. An
estimated archive component is placed against the available direct reference
cohort. The final combination retains the same 60/40 coefficients.

## Case matrix

| Situation | Result |
| --- | --- |
| Both components supported | Existing 60/40 score and ordering; direct values retained. |
| Gap missing at a tract point | Same-surface gap estimate from relevant references, with source scope and count. |
| Historical features below the existing 75% coverage requirement | Borrow a reference archive-proxy component instead of claiming target-native inference. |
| One or two usable references | Explicit very-limited-sample estimate, with no fabricated accuracy interval. |
| No usable component references | Context and next steps; no arbitrary score. |
| Target is known but lacks usable local model records | A separately labeled target estimate from available peer components, when both can be supported. |
| Sparse local competition | Neighborhood/borough/city supply context with support limits. Lack of observed competitors is not proof of demand. |
| All cuisine labels unknown | Unknown records stay in the denominator; do not claim confirmed absence of competition. |
| Partly unknown cuisine inventory | Deterministic lower/upper bounds for label uncertainty within recorded inventory. These are not population confidence intervals. |
| Cuisine not separately classified | Preserve the concept and identify the general-density basis; related categories remain context. |
| Missing general area features | Preserve available context and mark limited support; do not relabel neutral anchors as observed evidence. |
| Very small comparison cohort | Explicit provisional status and cohort size. A relative rank is not a business-success probability. |
| Feature column missing from the first source row | Recognize the column when it exists in other records. |
| NaN, infinity, booleans or negative feature values | Treat as missing rather than valid numeric evidence. |
| Duplicate source rows | Count an unambiguous identity once. |
| Conflicting restaurant or tract identities | Quarantine contradictory records; do not arbitrarily choose an identity. |
| Closed establishment has a newer inspection | Use its latest status, rather than resurrecting the older active record. |
| Future or invalid inspection date | Exclude the invalid record and expose a quality issue. Missing dates remain explicitly counted. |
| Invalid coordinates or tract identifiers in the master | Quarantine the invalid records. |
| Missing optional restaurant/storefront/transit files | Retain available model/context capability and expose source availability. |
| Empty, missing or unusable master | Structured unavailable result and repair guidance, rather than a server exception. |
| Unknown place | Explicit explanation and relevant name suggestions when available; no unrelated prediction. |
| Ambiguous area, such as “Astoria” | Return the actual neighborhood choices; require clarification before scoring that scope. |
| Coordinates outside verified NYC geometry | Reject unsupported geography; do not snap the request to a convenient NYC point. |
| Missing polygon data | Ask for a known tract/area identifier rather than guessing a geographic match. |
| Contradictory geography constraints | Preserve the constraints and explain the conflict. |
| Missing/corrupt model or gap artifact | Keep the requested rule fixed and return unavailable/context guidance; no automatic heuristic-model substitution. |
| Historical files or artifacts change | Invalidate cached artifact identity, including referenced snapshot files. |
| Source release changes during a detail request | Reject the mismatched response; retain the current selection. |
| Missing network/access bundle | Explicit access-unavailable result; do not reinterpret model fit as network access. |
| Missing property price or unverified property availability | Retain unknown values and existing budget/source distinctions; never invent asking terms. |
| Unsupported request fields or input types | Structured validation result before model/data work. |

## User-facing behavior

Place search now consults all installed areas instead of only the displayed
shortlist/property areas. A searched area can be opened and retained on refresh
without an old remembered property overriding it. Known low-data areas show
**Estimated inputs** and a **Data support and fallback sources** disclosure with
the reference scope, count and available proximity information.

The Advisor and evidence dossier identify borrowed components. Unknown places
receive explanations/choices through the assessment service. Jas's CSS, layout
and existing planning tools are retained.

## December 2 verification

- **619 demo Python tests passed**, including **111 focused base-case tests**.
- **39 backend Python tests passed; two PostGIS tests skipped** without a
  disposable database.
- **65 frontend Node tests passed**.
- The separate model acceptance command passed its tests and installed-data
  probes for common/rare/unclassified cuisines, no local inventory, reference
  estimates, ambiguous/unknown areas, invalid numeric input and missing artifacts.
- The browser fixture passed entry, modal focus, deferred details, debounce,
  charts, menu costs, Advisor scenarios and mobile checks.
- Installed-data browser checks passed for finding a low-data area beyond the
  shortlist, inspecting its borough references, refreshing the selection,
  handling unknown input, dark mode, and 390px/320px layouts. No page errors or
  checked page-width overflow.
- JavaScript syntax, backend/new reliability-module Ruff and Git whitespace
  checks passed.

Evidence is retained in `/Users/otismurray/Desktop/GroundWork/.local-backups/20261202`.
The original source data, local accounts and untracked project documents were
not replaced or uploaded. No GitHub push or production deployment was performed.

## Run the acceptance gate

From the project root:

```bash
.venv/bin/python scripts/check_model_readiness.py --verify --output /tmp/groundwork-model-readiness.json
```

Useful endpoints:

- `GET /api/models/readiness`: model/data availability, fixed weights and source issues.
- `POST /api/model/assess`: a flat JSON concept/location request, such as
  `{"borough":"Queens","cuisine":"korean","average_check":35}` or
  `{"geoid":"36047070202","cuisine":"korean"}`.
- `GET /api/assessment-policy`: thresholds, cases and component-backfill contract.

`GROUNDWORK_ASSESSMENT_MODE` defaults to `research`, which preserves the frozen
60/40 archive-proxy/cuisine-gap model. The optional `screening` mode requires an
explicit request/configuration; it is not an automatic replacement when a model
component fails.

## Finish for Friday December 4

### December 3 review completed

The ten GitHub branch tips and the pull-request list were checked again; no
new upstream implementation or Atharv handoff was found. The local source
review covered request validation, source quarantine, inference/artifact loading,
component borrowing, ranking, map caching, frontend integration and release gates.

The installed data had advanced to `20261203T162546Z_75ba3b13`: 2,327 master
tracts, 249 documented columns, and the same 2,243 eligible scoring tracts.
The integrated feature matrix passed structural checks. This does not establish
readiness to train a verified business-outcome model.

The review found and fixed additional cases:

- Valid JSON with the wrong top-level type in model configuration/artifacts now
  produces an unavailable result rather than an attribute-error response.
- Malformed source/snapshot structures are rejected before inference.
- Numeric values supplied for names or categorical choices are rejected rather
  than interpreted as default choices. Nonfinite numeric concept inputs are invalid.
- Quarantined master identities cannot reenter through the full area catalog,
  restaurant reference inventory or map grid.
- Model heatmaps refresh when artifact, data or geography revisions change.
  Replacing a cuisine surface while preserving its size and modification time
  also invalidates its cache. An inference failure cannot be labeled an available
  model heatmap.
- Missing or unreadable map geometry produces explicit guidance while the area
  scoring service remains independently available.

All **2,243 Korean-model tract scores** were compared with commit `9e36580` on
the same December 3 data: **zero changed scores**, maximum difference **0.0**.
All **62 cuisine categories** were exercised citywide, plus six representative
concepts in each of the five boroughs: **92 passing ranking scenarios**. Every
scenario returned its expected eligible cohort and retained the exact 60/40
formula. Guest-spend inputs of $5, $18, $35, $110 and $250 produced identical
model scores. A known tract without an eligible model row returned a separately
labeled reference estimate with source counts.

Validation after the fixes:

- **646 demo Python tests**, including **138 focused base-case tests**.
- **82 research-code tests**.
- **41 backend tests**, including both PostGIS integration tests in a new,
  disposable database that was removed afterward; no database tests skipped.
- **65 frontend Node tests**.
- Browser fixture and installed-data desktop, dark-mode, 390px and 320px checks
  passed, including low-data search, source disclosure, selection persistence and
  unknown-place guidance, without page errors or checked horizontal overflow.
- Ruff and Git whitespace checks passed.

The local release check initially identified stale optional screening tiles from
the October 29 data. The local database now has snapshot
`screening_review_20261203_1`, containing 9,601 precomputed cells across the
supported levels. The previous immutable snapshot was retained. The release
check now reports no failures or warnings; an actual nonempty vector tile and
repeat-request Redis cache hit were verified. These concept-context tiles remain
distinct from the research location-score heatmap.

Review evidence, the previous map pointer and aggregate results are retained at
`/Users/otismurray/Desktop/GroundWork/.local-backups/20261203`. Local previews were
restarted with the reviewed code. No GitHub push or public deployment was made.

### December 4: required Atharv implementation and experiment approval

The project owner explicitly requires Atharv's implementation for the final
version. The currently connected four-feature artifact must not be signed off
as that implementation, even when its operational acceptance gate passes.

The supplied Claude-session notes describe copied November 29 experiments,
ranking 1,000 synthetic listings and comparing a full model with reduced-feature
candidates. They report no changes to the original project code. The notes do
not contain executable scripts, saved weights, preprocessing or fold results.
The reduced candidate retains five location variables plus `is_chain` and
`open_year`; the exact native feature order must be checked from its artifact.

The original author was resolved from team commit `40e0c0d` to GitHub account
[`AtharvMadne23`](https://github.com/AtharvMadne23). Both visible personal
repositories and their sole `main` branches were inspected:
[`CVD_Final_Project`](https://github.com/AtharvMadne23/CVD_Final_Project) and
[`Midterm-CVD-check-in`](https://github.com/AtharvMadne23/Midterm-CVD-check-in).
They contain trading-model projects. The team repository's ten branch tips are
unchanged; `ADM6112-complete-v1` still points to October 21 commit `40e0c0d`.
No November 29 experiment folder or reduced-model artifact was found in those
accessible sources, the local project, or relevant downloaded project archives.
A private or differently named repository may require its exact URL/access.

The older local October reference models have 50 native input features. Their
presence does not verify the later baseline described in the notes. The source
version, native feature list and reference outputs must be reconciled explicitly.

The December 4 rerun of the current-model gate passed **191 acceptance tests**
and its installed-data probes on source commit `b6971a8`. This evidence applies
to the currently installed archive-proxy implementation only.
The active data release is `20261204T170749Z_726d437f`. Its optional local
screening tiles were refreshed as `screening_review_20261204_1`; the service
release check and desktop/mobile browser checks pass. The required Atharv
adoption remains pending, independently of these baseline checks. The
[machine-readable decision record](MODEL_APPROVAL_2026-12-04.json) pins this
scope, baseline hashes, evidence and candidate statuses.

| Candidate or change | Decision as of December 4 | Evidence needed for adoption |
| --- | --- | --- |
| Currently connected four-feature archive proxy | Operational checks pass; does not satisfy the required Atharv implementation | Preserve as a recoverable baseline; do not relabel it. |
| Atharv's baseline described in the notes | Pending executable handoff and verification | Exact code revision, native model, schema/preprocessing, source identities and reference predictions. |
| Five-location-variable candidate | Experimental; not approved for adoption | Reproduce its outputs and evaluate feature selection entirely within training folds. |
| Other reduced/reweighted candidates | Experimental; no default change | Same comparison protocol; no selection based on attractive results from reused test folds. |
| Bronx shortlist minimum | Proposed selection policy; not implemented or enabled | Explicit product choice and tests for eligibility, shortages, ties, duplicates and disclosure; retain original scores and all user constraints. |

#### Required executable handoff

Request `experiments/balance_2026-11-29` with `rank_listings.py`,
`select_features.py`, `train_reduced.py`, their imported source modules/dependency
versions, `runs/baseline` and `runs/reduced_k5`. Include the native XGBoost model
files and metadata, exact preprocessing/feature order, source-data references or
checksums, seeds/settings, fold assignments, per-fold held-out predictions and
evaluation outputs. Include both `listings_ranked.csv` reference exports. A CSV
ranking alone cannot score an unseen location.

#### Approval gates, in execution order

1. **Identity and reproducibility.** Pin a source revision and SHA-256 of every
   model/input artifact. Confirm native objective, horizon, distribution/scale,
   feature order and missing-value behavior. Run in isolation without changing
   the active model or training during web requests.
2. **Parity with the author's outputs.** Reproduce the supplied listing scores
   by stable listing/tract IDs on the same inputs. Fix numeric tolerance from
   the reference export's precision before comparison. Distinguish the
   survival-only listing export from the final 60/40 relative score. Reconcile
   any mismatch in chain status, reference opening year, competition date or
   missing-feature preprocessing.
3. **Honest experiment evaluation.** Compare baseline and candidates on matched
   rows, outcome definitions and neighborhood-grouped outer folds. Fit
   imputation, correlation pruning and feature selection using training data
   inside each fold; use inner folds for tuning. Verify source availability and
   label time boundaries. Report overall and per-borough performance, sample
   counts, uncertainty and coverage. The reported 0.568 versus 0.559 is not
   independent evidence of improvement because the notes disclose reuse of
   evaluation folds for feature selection. Do not demand an arbitrary high
   accuracy number or promote a candidate using that difference alone.
4. **Operational contract.** Connect the verified implementation explicitly and
   rerun the fixed 60/40/base-case suite against it. Test absent/partial features,
   rare cuisines, empty local inventory, no usable references, malformed input,
   missing artifacts, all five boroughs, prices, budgets and geography. Borrowed
   evidence must be labeled and must never be reused as an observed reference.
   Author parity is tested on direct inputs; operational fallback estimates are
   evaluated and disclosed separately.
5. **Site integration.** Verify area/property joins, synthetic listing labels,
   heatmap consistency and cache invalidation, search, source disclosure,
   Advisor, refresh and mobile. Retain Jas's design. Rebuild only affected local
   map layers and rerun both readiness commands.
6. **Versioned technical release decision.** Record the selected candidate,
   source/model/data hashes, commands, evidence paths, test results, scope and
   exclusions, reviewer and project-owner signoff. Freeze the passing code/data
   pair and preserve rollback pointers. Record failed or unavailable gates
   explicitly; passing the old model's tests does not approve a new artifact.

These gates can support a capstone/prototype technical release. A separate claim
of calibrated business-survival prediction requires independently supported
outcomes and evaluation. Existing frozen research-only/production-disallowed
artifact flags must remain truthful. No final Atharv adoption or scientific
production approval has been issued on the basis of the pasted notes.

### Remaining team and release actions

- December 2: fixed-rule hardening, source-backed estimates, validation and case
  coverage are implemented and locally verified.
- December 3: technical review and representative-result checks are complete;
  review the results with the team. If Atharv's handoff arrives, compare its features, time boundaries,
  missing-value behavior and 60/40 definition against these tests before adopting it.
- December 4: run the acceptance command against the exact demo/release data,
  exercise common and low-data searches, and freeze the passing code/data pair.

The acceptance gate verifies operational handling of these cases. The current
artifact remains an archive proxy with its original research-only approval
flags; new outcome validation and Atharv's replacement-model review are separate
from this operational signoff.
