# Menu Studio Data Sources

Recipe discovery and ingredient costing are local planning tools. They do not
change the survival model, Huff calculation, or location-ranking configuration.

## Recipe Library

The Wikibooks Cookbook snapshot contains 3,895 records; 3,805 have usable
ingredients and methods within the editor's 30-line limit. Search is by recipe
name, ingredients and category, not verified cuisine, allergens or popularity.
The existing editorial concept ideas remain available separately.
The concept catalog has 377 editorial ideas across 34 cuisine/category keys
plus general-purpose dishes. Ideas have no measured demand or price claim;
plant-based tags indicate candidates whose final ingredients need review.

- Publisher: https://huggingface.co/datasets/gossminn/wikibooks-cookbook
- Revision: `49fb73ea07d2a1380c15197db5589934937457ed`
- Reported collection: July 31, 2024
- License: https://creativecommons.org/licenses/by-sa/4.0/
- Local snapshot: `data/menu/wikibooks/recipes_parsed.mini.json`
- SHA-256: `67fd704a6d9280742d2f217ad9f9e4f50921b84fcdefdff9bac749a518c4d46b`

Install on another machine from the pinned download:

```sh
mkdir -p data/menu/wikibooks
curl -fL https://huggingface.co/datasets/gossminn/wikibooks-cookbook/resolve/49fb73ea07d2a1380c15197db5589934937457ed/recipes_parsed.mini.json -o data/menu/wikibooks/recipes_parsed.mini.json
```

The loader checks the checksum before serving records. Restart the app after
changing the snapshot. Data files are ignored by Git and are not bundled with
the application. Missing files produce a visible library error; custom dishes
and editorial ideas remain usable.

Original ingredients, yield text, source links and contributor attribution are
retained. Added recipes and CSV exports identify adapted recipe data under
CC BY-SA 4.0, separate from the application code. Photographs are not imported.
Quantities and yields require review; missing or ambiguous inputs remain blank.

## Ingredient Price References

Thirteen BLS average-price series supply optional ingredient references. The
initial snapshot uses October 2026 observations downloaded November 11, 2026.
These are U.S. city-average retail prices, not NYC wholesale prices or supplier
quotes. They do not provide labor, overhead, allergens, nutrition or demand.

- Explanation: https://www.bls.gov/cpi/factsheets/average-prices.htm
- API: https://api.bls.gov/publicAPI/v2/timeseries/data/
- Derived snapshot: `data/menu/prices/bls_benchmarks.json`
- Raw response: hash-named JSON beside the derived snapshot

Refresh explicitly, outside application requests:

```sh
.venv/bin/python demo/refresh_menu_prices.py
```

Rebuild without a network request using the raw filename in the snapshot:

```sh
.venv/bin/python demo/refresh_menu_prices.py --offline data/menu/prices/bls_821c35ad3033cab5.json
```

Raw checksums and published series/month/value are checked when references are
read. Only exact supported ingredient aliases and compatible mass, volume or
count units match. No density conversion is inferred. Each reference requires
an explicit user click; its series, month, unit price and raw checksum are saved
with the recipe. Editing its ingredient, unit or price removes that provenance.
Unmatched ingredients require manual prices. Incomplete recipes cannot replace
a dish's ingredient cost. BLS references are estimates, not purchasing advice.

## Validation

```sh
PYTHONPATH=demo .venv/bin/python -m unittest demo.test_menu_data demo.test_menu_planning demo.test_menu_catalog demo.test_auth -q
node --test backend/tests/frontend_*.test.cjs
```

The recipe checksum, conservative parsing, unit conversion, unsupported matches,
API failure states and persisted provenance are covered by focused tests.
