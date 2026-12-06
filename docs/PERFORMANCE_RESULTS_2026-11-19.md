# Performance improvements — November 19, 2026

Implemented on `finalized/jas-integrated-2026-11-19`. The recoverable starting
point is `backup/pre-performance-2026-11-19` (`5a8d4b6`).

## Appearance and behavior

No CSS files or visible template structure changed. The template changes only
asset URLs and script loading. Menu, Advisor-answer and dark-mode screenshots
matched the previous integration pixel-for-pixel. Explore matched outside its
map viewport; differences inside the viewport came from tile-loading state.
Desktop, 390px and 320px checks found no horizontal overflow or JavaScript page
errors. This verifies the checked states, not every possible interaction.

Rankings, scores, budgets, source distinctions, property inventory/order and
full-population comparison statistics are preserved. The proxy model and its
artifacts were not changed. Existing full dashboard API responses remain
available for integrations and server-side Advisor calculations.

## What changed

- The browser requests `/api/dashboard?view=summary`. It receives the complete
  map/search/property inventory, compact records for unselected areas, and full
  evidence for the selected area and saved areas. Repeated property model and
  internal policy fields are omitted from this browser transport.
- Selecting another area fetches `/api/dashboard/details/<geoid>` with the
  original concept settings and data-release identity. Requests are coalesced
  per area; responses from another release are rejected. Late selection
  responses cannot replace the current selection. Full evidence is restored
  before detailed panels render, with keyboard focus retained after rendering.
- Budget-slider input is debounced by 250 ms. A new search aborts the previous
  browser fetch while retaining stale-response checks. Browser cancellation
  does not guarantee termination of server-side work already in progress.
- HTML, JSON, CSS and JavaScript support negotiated gzip. Range responses,
  already encoded map tiles, and clients refusing gzip remain untouched.
- Static asset URLs use content fingerprints. Matching URLs receive one-year
  immutable caching; unversioned or mismatched URLs require revalidation.
  Dynamic HTML/JSON responses remain private and are not stored in shared caches.
- Chart.js is downloaded once when economics, menu analysis or a cash chart is
  first requested. Failed downloads can be retried. Charts retain their existing
  colors, options and placement.
- Welcome and brief overlays manage initial focus, Tab/Shift+Tab containment,
  background inertness and focus restoration. The previously disconnected
  **Edit restaurant brief** button now opens the existing brief form.
- Added a pinned Playwright development dependency, an isolated fabricated-data
  server, and browser checks to the GitHub workflow. They cover entry, modal
  focus, deferred details, budget debounce, chart loading, menu costing,
  Advisor preview/discard/apply and mobile overflow. The twelve-area fixture
  has a 40 KB uncompressed summary-response budget and uses no private dataset.

## Measurements

Measured the same Korean/Queens/$35 request on the optimized local process,
with 35 ranked areas and 235 property records in every response. Sizes below
are actual response-body bytes. Warm timings are medians of three sequential
requests per mode; these are local observations, not production benchmarks.

| Response mode | Body size | Warm median |
| --- | ---: | ---: |
| Original full API payload, identity encoding | 3,541,137 bytes | 0.342 s |
| Browser summary, identity encoding | 474,491 bytes | 0.331 s |
| Browser summary with gzip | 57,046 bytes | 0.349 s |

The summary reduces decoded JSON by **86.6%**. Summary plus gzip reduces
transferred bytes by **98.4%** relative to the original uncompressed response.
Server calculation time is broadly similar in this small sample; the main gains
are less data transferred and parsed, fewer redundant searches, deferred chart
loading and reusable static assets. Inventory is not truncated to manufacture a
smaller response. Other concepts/boroughs will have different sizes.

## Validation

- **508 demo Python tests passed**, including an exact full-versus-deferred area
  evidence comparison and unchanged ranking/inventory/statistics checks.
- **39 backend Python tests passed; two PostGIS tests skipped** without a local
  disposable database.
- **64 frontend Node tests passed**, including detail coalescing, stale-release
  rejection, budget debounce/cancellation and chart download/retry.
- The configured CI browser command passed locally using the pinned dependency,
  the real template/APIs and fabricated fixtures. Fixture summary: **22,443 bytes**;
  Chart.js loaded exactly once after a chart was requested.
- Installed-data browser smoke checks passed across the existing sections, live
  Advisor, published sample, light/dark themes, desktop and narrow layouts.
- Backend Ruff, all application JavaScript syntax and Git whitespace checks passed.

The workflow is configured for GitHub CI but has not been pushed or executed on
GitHub. Screenshots, measurements and local logs are retained in
`/Users/otismurray/Desktop/GroundWork/.local-backups/20261119-121140/verification/performance`.

The local Flask processes on ports 5001 and 5002 were restarted to load the new
Python code. Preview: <http://127.0.0.1:5002>.

## Further work

No broad shared model cache, framework migration or large dashboard-module split
was introduced. Those require separate profiling and can follow this completed
pass. Verified property coverage, production infrastructure and outcome-based
model validation remain separate work from these performance changes.
