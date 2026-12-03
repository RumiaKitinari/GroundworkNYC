"""Operational assessment contracts; no outcome probabilities are manufactured."""

import json
from collections import Counter, defaultdict
from datetime import date, datetime
from math import isfinite
from pathlib import Path

VERSION = "model-reliability-1.0"
MIN_COMPARISON_AREAS = 10
NYC_COUNTIES = {"005", "047", "061", "081", "085"}


def read_json_object(path):
    value = json.loads(Path(path).read_text())
    if not isinstance(value, dict):
        raise TypeError("Expected a JSON object in the model configuration or artifact.")
    return value


class AssessmentDataError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def nonnegative(value):
    if isinstance(value, bool):
        return None
    try:
        value = float(value)
        return value if isfinite(value) and value >= 0 else None
    except (TypeError, ValueError, OverflowError):
        return None


def valid_master_rows(rows):
    """Quarantine invalid and conflicting tract rows instead of ranking them."""
    groups = defaultdict(list)
    issues = Counter()
    for row in rows:
        geoid = str(row.get("geoid") or "").strip()
        if (len(geoid) != 11 or not geoid.isascii() or not geoid.isdigit()
                or geoid[:2] != "36" or geoid[2:5] not in NYC_COUNTIES):
            issues["invalid_tract_identifier"] += 1
            continue
        try:
            latitude = float(row.get("centroid_latitude", ""))
            longitude = float(row.get("centroid_longitude", ""))
            valid = (not isinstance(row.get("centroid_latitude"), bool)
                     and not isinstance(row.get("centroid_longitude"), bool)
                     and isfinite(latitude) and isfinite(longitude)
                     and 40.45 <= latitude <= 40.95 and -74.3 <= longitude <= -73.65)
        except (TypeError, ValueError, OverflowError):
            valid = False
        if not valid:
            issues["invalid_tract_coordinates"] += 1
            continue
        groups[geoid].append({**row, "geoid": geoid})
    accepted = []
    for records in groups.values():
        if any(record != records[0] for record in records[1:]):
            issues["conflicting_tract_identity"] += len(records)
        else:
            accepted.append(records[0])
            issues["duplicate_tract_rows"] += len(records) - 1
    return accepted, {key: count for key, count in issues.items() if count}


def restaurant_inventory(rows, tract_lookup, canonical_labels):
    """One unambiguous current record per identity, independent of input order."""
    groups = defaultdict(list)
    issues = Counter()
    canonical = {label.casefold(): label for label in canonical_labels}
    unknown = {"", "other", "not listed/not applicable", "unknown", "unclassified", "n/a"}
    for row in rows:
        identifier = str(row.get("camis") or "").strip()
        if not identifier:
            issues["missing_restaurant_identity"] += 1
            continue
        timestamp = str(row.get("inspection_date") or "").strip()
        observed = None
        if timestamp:
            try:
                observed = date.fromisoformat(timestamp[:10])
            except ValueError:
                try:
                    observed = datetime.strptime(timestamp, "%m/%d/%Y").date()
                except ValueError:
                    issues["invalid_restaurant_date"] += 1
                    continue
            if observed > date.today():
                issues["future_restaurant_date"] += 1
                continue
        else:
            issues["missing_restaurant_date"] += 1
        groups[identifier].append((observed.toordinal() if observed else 0, row))
    result = []
    for identifier, records in groups.items():
        latest = max(timestamp for timestamp, _ in records)
        current = [row for timestamp, row in records if timestamp == latest]
        identities = set()
        for row in current:
            label = str(row.get("cuisine_description") or "").strip()
            label = "unknown" if label.casefold() in unknown else canonical.get(label.casefold(), label)
            active = str(row.get("active_establishment", "")).strip().casefold() in {"true", "1", "yes", "y"}
            identities.add((str(row.get("geoid") or "").strip(), label, active))
        if len(identities) != 1:
            issues["conflicting_restaurant_identity"] += 1
            continue
        geoid, label, active = identities.pop()
        if not active:
            continue
        if geoid not in tract_lookup:
            issues["restaurant_outside_tract_inventory"] += 1
            continue
        result.append({**current[0], "camis": identifier, "geoid": geoid,
                       "source_cuisine_description": current[0].get("cuisine_description"),
                       "cuisine_description": label, "active_establishment": "true"})
        issues["duplicate_restaurant_rows"] += len(current) - 1
    return result, {key: count for key, count in issues.items() if count}


def supply_bounds(same, known, total):
    """Deterministic bounds for unlabelled records, not a population interval."""
    if total <= 0:
        return {"lower": None, "upper": None, "basis": "No recorded inventory"}
    return {"lower": round(same / total, 6), "upper": round((same + total - known) / total, 6),
            "basis": "Recorded inventory only; unknown labels may belong to the selected cuisine",
            "population_confidence_interval": False, "unobserved_restaurants_included": False}


def assessment_contract(row, cohort_size):
    policy = row.get("assessment_policy", {})
    support = row.get("concept_evidence", {}).get("support", {})
    reasons = []
    if not policy.get("recommendation_eligible"):
        reasons.append("insufficient_general_data")
    if cohort_size < MIN_COMPARISON_AREAS:
        reasons.append("small_comparison_cohort")
    if support.get("mode") != "cuisine_supply_supported":
        reasons.append("limited_cuisine_support")
    if not support.get("local_inventory_records"):
        reasons.append("no_local_recorded_inventory")
    if support.get("label_coverage", 0) < .7:
        reasons.append("incomplete_cuisine_labels")
    if row.get("concept_evidence", {}).get("median_household_income") is None:
        reasons.append("missing_affordability_evidence")
    eligible = policy.get("recommendation_eligible", False)
    ranking = row.get("ranking_components") or {}
    model_basis = ranking.get("target") == "archive_persistence_proxy"
    if ranking.get("gap_reference_evidence"):
        reasons.append("borrowed_cuisine_gap_component")
    if ranking.get("survival_reference_evidence"):
        reasons.append("borrowed_archive_proxy_component")
    if model_basis and not policy.get("screening_recommendation_eligible", True):
        reasons.append("limited_current_area_context")
    model_status = ("estimated_model_score" if ranking.get("has_estimated_components") else
                    "provisional_model_score" if reasons else "model_score_available")
    return {"version": VERSION, "status": "insufficient_evidence" if not eligible else
            model_status if model_basis else "provisional_screening" if reasons else "supported_screening",
            "reasons": reasons, "comparison_areas": cohort_size,
            "small_sample": cohort_size < MIN_COMPARISON_AREAS,
            "score": row.get("opportunity") if eligible else None,
            "score_is_probability": False, "survival_probability": None, "visit_forecast": None,
            "ranking_weights": ranking.get("weights") if model_basis else None,
            "fallback_scope": support.get("reference_scope", "unavailable"),
            "target_geography_changed": False, "constraints_relaxed": False,
            "calibrated_accuracy_available": False,
            "next_actions": list(policy.get("required_actions", []))}
