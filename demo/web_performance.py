"""Small dashboard responses and HTTP asset handling without changing scoring."""

import gzip
import hashlib
from functools import lru_cache
from pathlib import Path

from flask import request, url_for


def dashboard_summary(payload, args):
    """Keep the complete inventory, and send detailed evidence for the active area."""
    selected = args.get("detail_id") or payload["selected"]
    property_id = args.get("detail_property_id")
    if property_id:
        selected = next((row["location_id"] for row in payload["properties"]
                         if row["id"] == property_id), selected)
    elif not args.get("detail_id"):
        selected = next((row["location_id"] for row in payload["properties"]
                         if row.get("lead_type") == "synthetic"), selected)
    full_ids = {selected, *(row["id"] for row in payload["saved_locations"])}

    def location(row):
        if row["id"] in full_ids:
            return {**row, "_details_loaded": True}
        fields = {"id", "geoid", "name", "borough", "latitude", "longitude", "opportunity",
                  "archetype", "confidence_score", "inverse_walkability", "activity", "customer",
                  "transit", "walkability", "competition", "whitespace", "cost", "business_draw",
                  "business_draw_coverage", "rent", "rent_label", "sqft", "x", "y", "has_estimated_components"}
        return {**{key: value for key, value in row.items() if key in fields},
                "market_profile": {key: value for key, value in row.get("market_profile", {}).items()
                                   if key in {"active_restaurants", "population", "jobs"}},
                "assessment_policy": {key: value for key, value in row.get("assessment_policy", {}).items()
                                      if key in {"cuisine_mode", "recommendation_eligible"}},
                "_details_loaded": False}

    def property_row(row):
        # These duplicated model/policy records are never read by property views.
        result = {key: value for key, value in row.items()
                  if key not in {"survival", "ranking_components", "assessment_policy", "frontage",
                                 "ground_floor", "image_label", "model_version", "monthly_basis",
                                 "monthly_basis_label", "neighborhood", "notes", "ranking_basis",
                                 "ranking_mode", "source_type", "step_free_entry"}}
        if "customer_access" in result:
            result["customer_access"] = {key: value for key, value in result["customer_access"].items()
                                         if key in {"status", "index"}}
        if "site_evidence" in result:
            result["site_evidence"] = {key: value for key, value in result["site_evidence"].items()
                                       if key in {"status", "recorded_restaurants", "nearby_subway_stations",
                                                  "same_cuisine_restaurants"}}
        return result

    known = {row["id"] for row in payload["locations"] + payload["saved_locations"]}
    return {**payload,
            "locations": [location(row) for row in payload["locations"]],
            "saved_locations": [location(row) for row in payload["saved_locations"]],
            "explored_locations": [location(row) for row in payload.get("explored_locations", [])],
            "property_locations": [location(row) for row in payload["property_locations"] if row["id"] not in known],
            "properties": [property_row(row) for row in payload["properties"]],
            "transport": "summary-v1"}


@lru_cache(maxsize=128)
def _asset_digest(path, revision):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:16]


def install_http_performance(app):
    def asset_url(filename):
        path = Path(app.static_folder) / filename
        stat = path.stat()
        version = _asset_digest(str(path), (stat.st_mtime_ns, stat.st_size, stat.st_ctime_ns))
        return url_for("static", filename=filename, v=version)

    app.jinja_env.globals["asset_url"] = asset_url

    @app.after_request
    def optimize_response(response):
        if request.endpoint == "static" and response.status_code in {200, 304}:
            filename = (request.view_args or {}).get("filename", "")
            if request.args.get("v") and request.args["v"] == asset_url(filename).rsplit("v=", 1)[-1]:
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            else:
                response.headers["Cache-Control"] = "no-cache"
        elif response.mimetype in {"text/html", "application/json"}:
            # Dashboard queries can contain a concept or saved-area identifiers.
            response.headers.setdefault("Cache-Control", "private, no-store")

        compressible = response.mimetype in {
            "text/html", "application/json", "text/css", "text/javascript", "application/javascript",
            "image/svg+xml", "application/geo+json",
        }
        if not compressible or response.status_code != 200 or response.headers.get("Content-Encoding"):
            return response
        response.vary.add("Accept-Encoding")
        if (request.method == "HEAD" or "Range" in request.headers
                or not request.accept_encodings["gzip"] or request.headers.get("If-Range")):
            return response
        response.direct_passthrough = False
        body = response.get_data()
        if len(body) >= 1024:
            encoded = gzip.compress(body, compresslevel=5, mtime=0)
            if len(encoded) < len(body):
                response.set_data(encoded)
                response.headers["Content-Encoding"] = "gzip"
                if response.get_etag()[0]:
                    response.set_etag(response.get_etag()[0], weak=True)
        return response
