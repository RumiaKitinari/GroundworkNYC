"""Bounded, backward-compatible account planning payloads."""
import hashlib
import math
import re
from urllib.parse import urlsplit
from business_plan import CHECKLIST_KEYS, planning_inputs
from economics import scenario, OPTIONAL_DEFAULTS
from menu_planning import recipe_cost


def valid_plans(plans):
    if not isinstance(plans, dict) or len(plans) > 50:
        return False
    for key, plan in plans.items():
        if not isinstance(key, str) or len(key) > 500 or not isinstance(plan, dict):
            return False
        if set(plan) - {"property_ids", "selected_property_id", "draft", "scenarios", "basket", "menu_details", "planning_inputs", "checklist"}:
            return False
        try:
            planning_inputs(plan.get("planning_inputs", {}))
        except (ValueError, TypeError):
            return False
        checklist = plan.get("checklist", {})
        if not isinstance(checklist, dict) or set(checklist) - CHECKLIST_KEYS or any(not isinstance(value, bool) for value in checklist.values()):
            return False
        ids = plan.get("property_ids", [])
        if (not isinstance(ids, list) or len(ids) > 4
                or any(not isinstance(value, str) or len(value) > 120 for value in ids)):
            return False
        selected = plan.get("selected_property_id", "")
        if not isinstance(selected, str) or len(selected) > 120:
            return False
        scenarios = plan.get("scenarios", {})
        if not isinstance(scenarios, dict) or len(scenarios) > 12 or any(not isinstance(name, str) or not 1 <= len(name) <= 60 for name in scenarios):
            return False
        fields = {"monthly_rent", "monthly_fixed", "operating_days", "price", "unit_cost", "daily_covers", "capacity", "elasticity", "congestion_cost", "profit_target"}
        for draft in [plan.get("draft", {}), *scenarios.values()]:
            if not isinstance(draft, dict):
                return False
            if draft:
                if not fields <= set(draft) or set(draft) - fields - set(OPTIONAL_DEFAULTS) or any(not isinstance(value, (str, int, float)) or isinstance(value, bool) or len(str(value)) > 30 for value in draft.values()):
                    return False
                try:
                    scenario(draft)
                except (ValueError, TypeError, KeyError, OverflowError):
                    return False
        if any(not draft for draft in scenarios.values()):
            return False
        basket = plan.get("basket", {})
        if not isinstance(basket, dict) or len(basket) > 100:
            return False
        if any(not isinstance(item, str) or len(item) > 120 or not isinstance(qty, (int, float)) or isinstance(qty, bool) or not math.isfinite(qty) or not 0 <= qty <= 10 for item, qty in basket.items()):
            return False
        details = plan.get("menu_details", {})
        if not isinstance(details, dict) or len(details) > 100:
            return False
        for item, detail in details.items():
            if not isinstance(item, str) or len(item) > 120 or not isinstance(detail, dict) or set(detail) - {"ingredients", "complexity", "recipe", "recipe_source", "price_sources"}:
                return False
            source = detail.get("recipe_source")
            if source is not None:
                if not isinstance(source, dict) or set(source) != {"id", "url"} or not all(isinstance(v, str) for v in source.values()): return False
                url = source["url"]
                if len(url) > 2000 or urlsplit(url).scheme != "https" or urlsplit(url).netloc != "en.wikibooks.org" or not urlsplit(url).path.startswith("/wiki/Cookbook:"): return False
                if source["id"] != "wikibooks:" + hashlib.sha256(url.encode()).hexdigest()[:20]: return False
            sources = detail.get("price_sources", {})
            if not isinstance(sources, dict) or len(sources) > 30: return False
            for index, value in sources.items():
                if not isinstance(index, str) or not index.isdecimal() or not 0 <= int(index) < 30: return False
                if not isinstance(value, dict) or set(value) != {"series_id", "period", "unit", "unit_cost", "snapshot_sha256", "ingredient_name"}: return False
                if not isinstance(value["ingredient_name"], str) or not 1 <= len(value["ingredient_name"]) <= 80: return False
                if not isinstance(value["series_id"], str) or not re.fullmatch(r"APU\d{10}", value["series_id"]): return False
                if not isinstance(value["period"], str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value["period"]): return False
                if not isinstance(value["unit"], str) or not 1 <= len(value["unit"]) <= 20: return False
                if not isinstance(value["snapshot_sha256"], str) or not re.fullmatch(r"[0-9a-f]{64}", value["snapshot_sha256"]): return False
                cost = value["unit_cost"]
                if isinstance(cost, bool) or not isinstance(cost, (int, float)) or not math.isfinite(cost) or not 0 <= cost <= 10000: return False
                draft=detail.get("recipe")
                if not isinstance(draft,dict) or not isinstance(draft.get("lines"),list): return False
                lines=draft["lines"]
                if int(index)>=len(lines): return False
                line=lines[int(index)]
                if not isinstance(line, dict): return False
                try:
                    if line.get("name")!=value["ingredient_name"] or line.get("unit")!=value["unit"] or abs(float(line.get("unit_cost"))-cost)>1e-10: return False
                except (ValueError, TypeError): return False
            if not isinstance(detail.get("ingredients", ""), str) or len(detail.get("ingredients", "")) > 300:
                return False
            if detail.get("complexity", "standard") not in {"simple", "standard", "complex"}:
                return False
            if "recipe" in detail:
                try:
                    recipe_cost(detail["recipe"])
                except (ValueError, TypeError):
                    return False
    return True
