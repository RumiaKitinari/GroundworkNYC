# Groundwork optimization review — November 19, 2026

The finalized local integration keeps Jas's design and the added tools. The next
round should improve loading, accessibility and reliability without redesigning
the product.

The first implementation pass is complete. See [measured results and validation](PERFORMANCE_RESULTS_2026-11-19.md). The observations below record the original baseline.

## Measurements

Measured the integrated local Flask process, with the installed private data and
active archive-proxy/cuisine-gap model. These are individual local observations,
not percentile benchmarks or estimates of a deployed user's experience.

Request: `/api/dashboard?cuisine=korean&borough=Queens&average_check=35&price_mode=exact`.

| Observation | Result |
| --- | --- |
| First request to the newly started process | 3.472 seconds |
| Subsequent warm request | 0.532 seconds |
| Uncompressed dashboard response | 3,541,137 bytes |
| Eligible Queens tracts | 690 |
| Returned primary areas / property rows | 35 / 235 |
| Full tract records accompanying properties | 231 |
| `property_locations` JSON | Approximately 1.96 MB |
| `properties` JSON | Approximately 1.26 MB |
| `locations` JSON | Approximately 0.30 MB |
| Custom JavaScript, before compression | 360,338 bytes |
| Custom CSS, before compression | 173,697 bytes |
| MapLibre / Chart.js files loaded by the main template | 1,013,855 / 206,279 bytes |
| Warm six-scenario Decision Lab request | 0.343 seconds |

Section sizes use compact JSON serialization; the server's complete response
accounts for the remaining fields and encoding differences. Property and tract
records contain detailed evidence/provenance regardless of which panel is open.

Keyboard check: on the initial welcome overlay, the first Tab focused the
background **Edit restaurant brief** button. The modal's `aria-modal` attribute
does not itself prevent keyboard interaction with the page behind it.

## Recommended order

| Priority | Change | Reason and acceptance check |
| --- | --- | --- |
| 1 | Return compact initial map/list data; fetch selected tract/property evidence on demand. Page property inventory while preserving result totals and selected/saved records. | Property records and their accompanying tracts account for about 91% of the response. Target an initial response below 500 KB; verify identical ranking, map selection, saved comparisons, budgets, and full-population mean/median. Do not compute statistics from a paginated shortlist. |
| 1 | Debounce budget-slider searches and cancel obsolete fetches. | `rentRange` calls `loadDashboard()` on each input event. The request counter prevents stale rendering but still permits obsolete requests and response parsing. Use a short debounce and AbortController, retaining the stale-response guard; test rapid changes and final selected budget. Browser cancellation alone may not stop server-side computation. |
| 1 | Give welcome/brief dialogs managed keyboard focus. | Move focus into an opened modal, make background controls inert while open, contain Tab/Shift+Tab, and restore focus on close. Preserve current validation focus and autocomplete behavior. Verify keyboard-only entry, cancel/reopen and screen-reader labeling. Jas's visual layout need not change. |
| 2 | Serve compressed responses and consistently fingerprinted static assets in the production server. | The measured JSON was uncompressed. Static assets currently use manually maintained query versions. Measure actual transferred bytes and revalidation; use long-lived caching only with content/version changes. Keep account/workspace responses private. |
| 2 | Load charts, recipe tools and Advisor code when their sections are used; split the large dashboard module by feature. | Charts and all planning/Advisor code load at entry even for map-only use. MapLibre is needed for Explore, while Chart.js can be deferred until a chart opens. Preserve execution order, module initialization once, exports and sample-to-live transitions. Measure first-interactive performance before/after. A framework migration is unnecessary for this work. |
| 2 | Profile repeated ranking, inference and evidence-building before adding shared caches. | The first/warm request difference suggests reusable work; Advisor already shares predictions within a scenario request. Any broader cache must include data release, model/gap artifact, concept and relevant geography; return isolated records so scenario calculations cannot mutate cached results. Keep personal workspaces separate. |
| 2 | Add a reproducible browser smoke check and performance budget to CI. | Current CI runs frontend units and selected Python tests; local browser checks caught an accessibility defect those checks miss. Include guest/brief entry, map selection, menu cost transfer, economics, Advisor apply/discard/undo, and narrow layout with a small deterministic fixture. Keep private datasets out of CI. |
| 3 | Improve data availability and freshness messaging at the point of use. | Retain distinctions between synthetic scenarios, registry records and sourced leads. Show current source coverage and verification dates; prioritize verified property availability/rent coverage. Continue calling the model an archive proxy until validated outcomes exist. |

The first pass implements compact/on-demand area evidence, redundant-search prevention, modal focus, compression, asset fingerprints, deferred Chart.js and browser CI checks. The full inventory is retained. Broader module splitting, shared calculation caches and data coverage remain future work; see the linked results for exact measurements and scope.

## Release follow-through

The integrated source is committed locally on
`finalized/jas-integrated-2026-11-19`. The branch audit and test evidence are in
[the integration record](FINALIZED_INTEGRATION_2026-11-19.md).

Before a production release, verify the intended data package and runtime,
exercise PostGIS if used, and establish production process management, backups,
monitoring and account recovery. The current successful local merge is not a
claim that these deployment tasks are complete.
