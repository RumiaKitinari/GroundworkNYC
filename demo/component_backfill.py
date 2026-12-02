"""Source-backed component estimates; never relabel borrowed values as observations."""

from math import asin, cos, isfinite, radians, sin, sqrt
from statistics import median


def numeric(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and isfinite(value)


def distance(target, reference):
    try:
        lat1 = float(target.get("latitude", target.get("centroid_latitude")))
        lon1 = float(target.get("longitude", target.get("centroid_longitude")))
        lat2 = float(reference.get("latitude", reference.get("centroid_latitude")))
        lon2 = float(reference.get("longitude", reference.get("centroid_longitude")))
        if not all(isfinite(value) for value in [lat1, lon1, lat2, lon2]):
            return float("inf")
        dlat, dlon = radians(lat2 - lat1), radians(lon2 - lon1)
        return 3958.8 * 2 * asin(min(1, sqrt(sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2)))
    except (TypeError, ValueError, OverflowError):
        return float("inf")


def borrow_component(target, references, *, minimum=3, maximum=20):
    """Nearest references in the narrowest supported scope; median is a scenario estimate."""
    unique = {}
    target_id = str(target.get("geoid") or target.get("id") or "")
    for reference in references:
        key = str(reference.get("reference_id") or reference.get("geoid") or reference.get("id") or "")
        if (not key or str(reference.get("geoid") or reference.get("id")) == target_id
                or not numeric(reference.get("value")) or not 0 <= reference["value"] <= 1
                or reference.get("is_imputed")):
            continue
        unique.setdefault(key, reference)
    candidates = list(unique.values())
    nta, borough = target.get("nta_code"), target.get("borough")
    pools = [("neighborhood", [row for row in candidates if nta and row.get("nta_code") == nta]),
             ("borough", [row for row in candidates if borough and row.get("borough") == borough]),
             ("city", candidates)]
    scope, pool = next(((scope, pool) for scope, pool in pools if len(pool) >= minimum), pools[-1])
    if not pool:
        return None
    ordered = sorted(pool, key=lambda row: (distance(target, row), str(row.get("reference_id") or row.get("geoid") or row.get("id"))))
    proximity_known = isfinite(distance(target, ordered[0]))
    chosen = ordered[:maximum] if proximity_known else ordered
    values = [row["value"] for row in chosen]
    distances = [distance(target, row) for row in chosen]
    return {"value": float(median(values)), "is_imputed": True, "scope": scope,
            "reference_count": len(values), "small_sample": len(values) < minimum,
            "reference_ids": [str(row.get("reference_id") or row.get("geoid") or row.get("id")) for row in chosen[:maximum]],
            "reference_ids_truncated": len(chosen) > maximum,
            "reference_range": [min(values), max(values)],
            "nearest_reference_miles": round(distances[0], 3) if isfinite(distances[0]) else None,
            "method": "Median of nearest available observed component references in the selected scope" if proximity_known else
                      "Median of all available observed references in the selected scope; proximity is unavailable",
            "uncertainty": "very_limited_reference_sample" if len(values) < minimum else "borrowed_area_evidence",
            "confidence_interval": None, "target_observation_available": False}
