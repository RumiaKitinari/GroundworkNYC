"""Validate a requested place and explain coverage without changing 60/40 ranks."""

import json
import re
import unicodedata
from dataclasses import replace
from difflib import get_close_matches
from functools import lru_cache
from math import isfinite
from pathlib import Path
from statistics import median

from werkzeug.datastructures import MultiDict


class AssessmentInputError(ValueError):
    def __init__(self, code, message, status=400, choices=None):
        super().__init__(message)
        self.code, self.status, self.choices = code, status, choices or []


def normalized(value):
    return " ".join(re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", value)
                          .encode("ascii", "ignore").decode().casefold()).split())


@lru_cache(maxsize=2)
def tract_polygons(filename, revision):
    from shapely.geometry import shape
    try:
        source = json.loads(Path(filename).read_text())
        geometries = []
        for feature in source["features"]:
            props = feature.get("properties", {})
            geometry = shape(feature["geometry"])
            if not geometry.is_valid or geometry.is_empty:
                raise ValueError("Invalid source polygon")
            geometries.append((str(props.get("geoid") or props.get("GEOID") or ""), geometry))
        if not geometries:
            raise ValueError("Empty geography")
        return geometries
    except (OSError, ValueError, KeyError, TypeError):
        raise AssessmentInputError("geography_unavailable", "Verified tract geometry is unavailable; use a known tract or area name.", 503)


def resolve_place(payload, package):
    selectors = sum([bool(payload.get("geoid")), bool(payload.get("area")),
                     "latitude" in payload or "longitude" in payload])
    if selectors > 1:
        raise AssessmentInputError("conflicting_location_inputs", "Choose a tract, an area name, or coordinates.")
    catalog = package.get("area_catalog") or [
        {"geoid": row["geoid"], "name": row.get("nta_name"), "borough": row.get("borough")}
        for row in package["tracts"]]
    borough = payload.get("borough", "")
    rows = [row for row in catalog if not borough or row.get("borough") == borough]
    if "geoid" in payload:
        geoid = payload["geoid"]
        if len(geoid) != 11 or not geoid.isascii() or not geoid.isdigit():
            raise AssessmentInputError("invalid_tract", "Use an eleven-digit NYC tract identifier.")
        matched = [row for row in rows if row["geoid"] == geoid]
        label = geoid
    elif "latitude" in payload or "longitude" in payload:
        try:
            latitude, longitude = float(payload["latitude"]), float(payload["longitude"])
            if (isinstance(payload["latitude"], bool) or isinstance(payload["longitude"], bool)
                    or not isfinite(latitude) or not isfinite(longitude)):
                raise ValueError()
        except (ValueError, KeyError, TypeError, OverflowError):
            raise AssessmentInputError("invalid_coordinates", "Supply finite numeric latitude and longitude.")
        if not (40.45 <= latitude <= 40.95 and -74.3 <= longitude <= -73.65):
            raise AssessmentInputError("outside_supported_geography", "This location is outside supported NYC geography.")
        path = Path(package["directory"]) / "geography/nyc_2020_census_tracts.geojson"
        try:
            stat = path.stat()
        except OSError:
            raise AssessmentInputError("geography_unavailable", "Verified tract geometry is unavailable; use a known tract or area name.", 503)
        from shapely.geometry import Point
        ids = [geoid for geoid, polygon in tract_polygons(str(path), (stat.st_mtime_ns, stat.st_size))
               if polygon.covers(Point(longitude, latitude))]
        if not ids:
            raise AssessmentInputError("outside_supported_geography", "This location is outside supported NYC tract geometry.")
        if len(ids) > 1:
            raise AssessmentInputError("ambiguous_location", "The point is on a tract boundary; choose a tract.", 409, ids[:8])
        matched = [row for row in rows if row["geoid"] in ids]
        label = ids[0]
    elif payload.get("area"):
        query = normalized(payload["area"])
        if query in {"nyc", "all nyc", "new york city"}:
            return rows, borough or "New York City"
        matched = [row for row in rows if normalized(row.get("name") or "") == query]
        if not matched:
            matched = [row for row in rows if re.search(r"\b" + re.escape(query) + r"\b", normalized(row.get("name") or ""))]
        choices = sorted({(row.get("name") or "") + " · " + (row.get("borough") or "") for row in matched})
        if len(choices) > 1:
            raise AssessmentInputError("ambiguous_area", "Choose the intended neighborhood and borough.", 409, choices[:8])
        label = payload["area"]
    elif borough:
        matched, label = rows, borough
    else:
        raise AssessmentInputError("location_required", "Choose a tract, neighborhood, borough, or coordinates.")
    if not matched:
        names = {normalized(row.get("name") or ""): row.get("name") for row in rows if row.get("name")}
        choices = [names[key] for key in get_close_matches(normalized(str(payload.get("area", ""))), names, n=5, cutoff=.45)]
        raise AssessmentInputError("unknown_area", "No installed NYC area matches these location constraints. Check the tract or choose a listed area.", 404, choices)
    return matched, label


FIELDS = {"area", "geoid", "latitude", "longitude", "borough", "profile", "cuisine", "concept_name",
          "description", "average_check", "price_mode", "price_tier", "dietary", "audience", "daypart",
          "service_style", "rent_cap", "purchase_budget", "deal_type", "assessment_mode", "sort_by"}
NUMERIC_FIELDS = {"latitude", "longitude", "average_check", "rent_cap", "purchase_budget"}


def assess(payload, package_loader, inputs_parser, ranker):
    if not isinstance(payload, dict) or payload.keys() - FIELDS:
        raise AssessmentInputError("unsupported_inputs", "Use supported concept and location fields; unsupported constraints require clarification.")
    if any(isinstance(value, (dict, list, bool)) or value is None or len(str(value)) > 500
           for value in payload.values()):
        raise AssessmentInputError("invalid_input_type", "Concept and location values must be text or finite numbers.")
    if any(not isinstance(payload[key], str) for key in {"area", "geoid", "borough"} & payload.keys()):
        raise AssessmentInputError("invalid_location_type", "Area names, boroughs and tract identifiers must be text.")
    if any(not isinstance(payload[key], str) for key in (FIELDS - NUMERIC_FIELDS) & payload.keys()):
        raise AssessmentInputError("invalid_input_type", "Concept names, descriptions and categorical choices must be text.")
    if any(isinstance(payload[key], (int, float)) and not isfinite(payload[key])
           for key in (NUMERIC_FIELDS - {"latitude", "longitude"}) & payload.keys()):
        raise AssessmentInputError("invalid_concept", "Numeric inputs must be finite.")
    if "area" in payload and not normalized(payload["area"]):
        raise AssessmentInputError("location_required", "Enter a recognizable area name.")
    values = {**payload}
    boroughs = {"queens": "Queens", "brooklyn": "Brooklyn", "manhattan": "Manhattan",
                "bronx": "Bronx", "staten island": "Staten Island"}
    if values.get("borough"):
        values["borough"] = boroughs.get(normalized(values["borough"]), values["borough"])
    if isinstance(values.get("area"), str) and normalized(values["area"]) in boroughs:
        named_borough = boroughs[normalized(values.pop("area"))]
        if values.get("borough") and values["borough"] != named_borough:
            raise AssessmentInputError("conflicting_location_inputs", "The area and borough constraints disagree.")
        values["borough"] = named_borough
    try:
        inputs = inputs_parser(MultiDict(values))
    except (ValueError, TypeError, OverflowError) as error:
        raise AssessmentInputError("invalid_concept", str(error))
    package = package_loader()
    matched, label = resolve_place(values, package)
    ranked, survival, access = ranker(inputs, package, with_access=True)
    if inputs.sort_by == "inverse_walkability" and access.get("status") != "available":
        return {"decision_status": "customer_access_unavailable", "score": None, "locations": [],
                "error": "Customer-access evidence is unavailable for the requested ranking.",
                "constraints_relaxed": False, "next_actions": ["restore_network_data_or_explicitly_choose_location_ranking"]}, 503
    city_reference = None
    if not ranked and inputs.borough:
        city_reference, city_status, _ = ranker(replace(inputs, borough=""), package, with_access=False)
        if city_reference and survival.get("status") == "no_eligible_tracts":
            survival = city_status
    if inputs.assessment_mode == "research" and survival.get("ranking_mode") != "survival_cuisine_gap":
        return {"decision_status": "model_unavailable", "error": "The requested 60/40 model components are unavailable.",
                "score": None, "locations": [], "ranking_weights": {"survival": .6, "cuisine_gap": .4},
                "constraints_relaxed": False, "next_actions": ["restore_and_validate_the_requested_model_artifacts"]}, 503
    ids = {row["geoid"] for row in matched}
    selected = [row for row in ranked if row["id"] in ids]
    scope_boroughs = {row.get("borough") for row in matched}
    context = [row for row in ranked if row.get("borough") in scope_boroughs]
    context_scope = ", ".join(sorted(str(value) for value in scope_boroughs if value))
    if not selected and not context:
        if city_reference is None and inputs.borough:
            city_reference, _, _ = ranker(replace(inputs, borough=""), package, with_access=False)
        context = city_reference or ranked
        if context:
            context_scope = "New York City"
    target_estimate = None
    if not selected and context:
        from component_backfill import borrow_component
        # Use observed peer components only; keep both coefficients at their original values.
        target = matched[0] if len(ids) == 1 else {"geoid": "scope:" + label,
                 "borough": next(iter(scope_boroughs)) if len(scope_boroughs) == 1 else None}
        references = {"survival_percentile": [], "cuisine_gap": []}
        metadata = {row["geoid"]: row for row in package["tracts"]}
        for row in context:
            components = row.get("ranking_components", {})
            for key, source_key in [("survival_percentile", "survival_reference_evidence"),
                                    ("cuisine_gap", "gap_reference_evidence")]:
                if source_key not in components and components.get(key) is not None:
                    references[key].append({**metadata.get(row["id"], {}), **row, "value": components[key]})
        proxy = borrow_component(target, references["survival_percentile"])
        gap = borrow_component(target, references["cuisine_gap"])
        if proxy and gap:
            target_estimate = {"score": round(100 * (.6 * proxy["value"] + .4 * gap["value"]), 2),
                               "ranking_weights": {"survival": .6, "cuisine_gap": .4},
                               "survival_percentile_reference": proxy, "cuisine_gap_reference": gap,
                               "is_imputed": True, "target_observation_available": False,
                               "score_is_probability": False}
    provisional = any(row.get("model_assessment", {}).get("reasons") for row in selected)
    status = ("insufficient_evidence" if not selected else "partial_coverage" if len(selected) < len(ids)
              else "provisional_assessment" if provisional else "assessment_available")
    if target_estimate:
        status = "estimated_from_broader_evidence"
    return {"decision_status": status, "requested_scope": label, "concept": inputs.concept.public(),
            "score": selected[0]["opportunity"] if len(ids) == 1 and selected else
                     target_estimate["score"] if target_estimate else None,
            "target_estimate": target_estimate,
            "score_is_probability": False, "survival_probability": None, "visit_forecast": None,
            "ranking_weights": survival.get("ranking_weights"), "ranking_mode": survival["ranking_mode"],
            "coverage": {"requested_tracts": len(ids), "scored_tracts": len(selected), "returned_tracts": min(5, len(selected))},
            "locations": selected[:5], "constraints_relaxed": False,
            "broader_context": {"scope": context_scope,
                                "scored_tracts": len(context), "median_model_score": median(row["opportunity"] for row in context) if context else None,
                                "target_score_imputed": bool(target_estimate), "used_in_target_score": bool(target_estimate)},
            "ranking_reference": inputs.borough or "All eligible NYC tracts",
            "missing_components": {"historical_tracts": survival.get("missing_historical_tracts", 0),
                                   "gap_tracts": survival.get("missing_gap_tracts", 0)},
            "source_availability": package.get("source_availability", {}),
            "data_release": package["data_release"], "release_id": package["release_id"],
            "next_actions": ["collect_local_evidence_or_review_broader_context"] if not selected else
                            ["verify_actual_premises_and_local_customer_demand"]}, 200
