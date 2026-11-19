"""Offline recipe discovery and explicitly selected retail price references."""
import hashlib
import json
import math
import re
import unicodedata
from fractions import Fraction
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1] / "data/menu"
RECIPE_PATH = ROOT / "wikibooks/recipes_parsed.mini.json"
RECIPE_SHA = "67fd704a6d9280742d2f217ad9f9e4f50921b84fcdefdff9bac749a518c4d46b"
PRICE_PATH = ROOT / "prices/bls_benchmarks.json"
LICENSE_URL = "https://creativecommons.org/licenses/by-sa/4.0/"
SPECS = {
    "APU0000701111": ("All-purpose white flour", "lb", ("flour", "all purpose flour", "plain flour", "white flour")),
    "APU0000701312": ("Uncooked long-grain white rice", "lb", ("white rice", "long grain white rice")),
    "APU0000701322": ("Dry spaghetti and macaroni", "lb", ("spaghetti", "macaroni")),
    "APU0000702111": ("White pan bread", "lb", ("white bread",)),
    "APU0000703112": ("Ground beef", "lb", ("ground beef", "minced beef")),
    "APU0000706111": ("Whole fresh chicken", "lb", ("whole chicken",)),
    "APU0000708111": ("Grade A large eggs", "dozen", ("egg", "eggs", "large eggs", "large egg")),
    "APU0000709112": ("Whole milk", "gallon", ("whole milk",)),
    "APU0000710212": ("Natural cheddar cheese", "lb", ("cheddar", "cheddar cheese")),
    "APU0000711211": ("Bananas", "lb", ("banana", "bananas")),
    "APU0000712112": ("White potatoes", "lb", ("white potatoes", "white potato")),
    "APU0000712211": ("Iceberg lettuce", "lb", ("iceberg lettuce",)),
    "APU0000712311": ("Field-grown tomatoes", "lb", ("tomato", "tomatoes", "field grown tomatoes")),
}
UNITS = {
    "g": ("mass", 1), "gram": ("mass", 1), "grams": ("mass", 1),
    "kg": ("mass", 1000), "kilogram": ("mass", 1000), "kilograms": ("mass", 1000),
    "oz": ("mass", 28.349523125), "ounce": ("mass", 28.349523125), "ounces": ("mass", 28.349523125),
    "lb": ("mass", 453.59237), "lbs": ("mass", 453.59237), "pound": ("mass", 453.59237), "pounds": ("mass", 453.59237),
    "ml": ("volume", 1), "milliliter": ("volume", 1), "milliliters": ("volume", 1),
    "l": ("volume", 1000), "liter": ("volume", 1000), "liters": ("volume", 1000),
    "gallon": ("volume", 3785.411784), "gallons": ("volume", 3785.411784),
    "each": ("count", 1), "egg": ("count", 1), "eggs": ("count", 1), "dozen": ("count", 12),
}


def normalized(text):
    return re.sub(r"[^a-z0-9]+", " ", text.casefold()).strip()


def ingredient_line(text):
    """Extract only a single leading quantity; ambiguous ranges remain unfilled."""
    original = text.strip()
    expanded = "".join(f" {Fraction(unicodedata.numeric(c)).limit_denominator(64)} " if c in "¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞" else c for c in original)
    match = re.match(r"^\s*(\d+(?:\.\d+)?(?:\s+\d+/\d+)?|\d+/\d+)\s+(.+)$", expanded)
    if not match or re.match(r"^(?:[-–—]|to\b|or\b)", match[2]):
        return {"name": original[:80], "quantity": "", "unit": "", "unit_cost": ""}
    try:
        quantity = float(sum(Fraction(v) for v in match[1].split()))
    except (ValueError, ZeroDivisionError):
        return {"name": original[:80], "quantity": "", "unit": "", "unit_cost": ""}
    rest = match[2].strip()
    if normalized(rest) in {"egg", "eggs", "large eggs", "large egg"}:
        return {"name": rest[:80], "quantity": quantity, "unit": "each", "unit_cost": ""}
    token = rest.split()[0].lower().rstrip(".")
    if token in UNITS or token in {"cup", "cups", "tablespoon", "tablespoons", "teaspoon", "teaspoons", "tbsp", "tsp", "clove", "cloves", "pinch", "pinches", "can", "cans", "slice", "slices"}:
        name = rest[len(rest.split()[0]):].strip()
        return {"name": name[:80], "quantity": quantity, "unit": token, "unit_cost": ""}
    if normalized(rest.split(",")[0]) in {"egg", "eggs", "large eggs", "large egg"}:
        return {"name": rest[:80], "quantity": quantity, "unit": "each", "unit_cost": ""}
    # Cups, cans, pinches and item sizes need an explicit user-selected costing unit.
    return {"name": rest[:80], "quantity": quantity, "unit": "", "unit_cost": ""}


def section_for(category):
    category = category.casefold()
    if any(x in category for x in ("dessert", "cake", "cookie", "pudding")): return "Desserts"
    if any(x in category for x in ("beverage", "drink", "cocktail")): return "Drinks"
    if any(x in category for x in ("soup", "appetizer", "salad")): return "Starters"
    if any(x in category for x in ("sauce", "dressing", "condiment")): return "Sides"
    return "Mains"


@lru_cache(maxsize=1)
def recipes():
    raw = RECIPE_PATH.read_bytes()
    if hashlib.sha256(raw).hexdigest() != RECIPE_SHA:
        raise ValueError("Recipe source checksum mismatch")
    result = {}
    for item in json.loads(raw):
        row = item.get("recipe_data", {})
        url = row.get("url", "")
        if urlsplit(url).hostname != "en.wikibooks.org" or not row.get("title"): continue
        lines = row.get("text_lines", [])
        ingredients = [v["text"] for v in lines if str(v.get("section") or "").casefold().startswith("ingredient") and v.get("line_type") in {"ul", "ol"} and isinstance(v.get("text"), str)]
        instructions = [v["text"] for v in lines if str(v.get("section") or "").casefold().startswith(("procedure", "direction", "method", "preparation", "instruction")) and v.get("line_type") in {"ul", "ol"} and isinstance(v.get("text"), str)]
        if not 1 <= len(ingredients) <= 30 or not instructions: continue
        info = row.get("infobox") or {}
        category = str(info.get("category") or "").split(":")[-1].replace("_", " ")
        servings = str(info.get("servings") or "")
        portions = int(servings) if servings.isdecimal() and 1 <= int(servings) <= 2000 else ""
        key = "wikibooks:" + hashlib.sha256(url.encode()).hexdigest()[:20]
        result[key] = {"id": key, "name": row["title"], "section": section_for(category), "category": category,
                       "ingredients": ingredients, "instructions": instructions, "servings_text": servings,
                       "source_url": url, "authors": "Wikibooks contributors", "license": "CC BY-SA 4.0",
                       "license_url": LICENSE_URL, "source_collected_on": "2024-07-31",
                       "cost_template": {"portions": portions, "waste_pct": 0, "lines": [ingredient_line(v) for v in ingredients]}}
    return result


def search_recipes(query="", section="all", offset=0, limit=12):
    if len(query) > 80 or section not in {"all", "Starters", "Mains", "Sides", "Desserts", "Drinks"}:
        raise ValueError("Choose a valid search and menu section")
    words = normalized(query).split()
    rows = [v for v in recipes().values() if (section == "all" or v["section"] == section) and all(w in normalized(v["name"] + " " + v["category"] + " " + " ".join(v["ingredients"])) for w in words)]
    rows.sort(key=lambda v: (not all(w in normalized(v["name"]) for w in words), v["name"].casefold()))
    return {"items": [{k: v[k] for k in ("id", "name", "section", "category", "source_url", "license", "license_url")} for v in rows[offset:offset+limit]],
            "total": len(rows), "offset": offset, "limit": limit, "library_total": len(recipes()),
            "basis": "Community recipe library; not measured popularity or verified cuisine/dietary fit"}


def price_rows():
    data = json.loads(PRICE_PATH.read_text())
    if not isinstance(data.get("items"), list): raise ValueError("Invalid price snapshot")
    raw_name=data.get("raw_file", "")
    if not isinstance(raw_name,str) or Path(raw_name).name!=raw_name: raise ValueError("Invalid source path")
    raw = (PRICE_PATH.parent/raw_name).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=data.get("raw_sha256"): raise ValueError("Price checksum mismatch")
    observations = { (series["seriesID"], f'{point["year"]}-{point["period"][1:]}'): point["value"]
                     for series in json.loads(raw).get("Results", {}).get("series", [])
                     for point in series.get("data", []) if re.fullmatch(r"M(0[1-9]|1[0-2])", point.get("period", "")) }
    for row in data["items"]:
        if row.get("series_id") not in SPECS or isinstance(row.get("price"),bool) or not isinstance(row.get("price"),(int,float)) or not math.isfinite(row["price"]) or row["price"]<=0: raise ValueError("Invalid ingredient reference")
        if row.get("source_unit") != SPECS[row["series_id"]][1] or row.get("snapshot_sha256")!=data["raw_sha256"]: raise ValueError("Invalid reference provenance")
        if float(observations.get((row["series_id"], row.get("period")), "nan")) != row["price"]: raise ValueError("Reference differs from published observation")
    return data


def benchmark_for(name, unit):
    clean_name = normalized(name)
    target = UNITS.get(unit.strip().casefold())
    if not target: return None
    for row in price_rows()["items"]:
        spec = SPECS.get(row["series_id"])
        if not spec or clean_name not in spec[2]: continue
        base = UNITS[spec[1]]
        if base[0] != target[0]: continue
        return {**row, "unit": unit, "unit_cost": round(row["price"] * target[1] / base[1], 8),
                "basis": "BLS U.S. city average retail reference; not a NYC wholesale or supplier quote"}
    return None
