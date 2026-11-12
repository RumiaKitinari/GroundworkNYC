"""Cartographic NYC extent from the complete integrated tract geography."""
import json
from functools import lru_cache
from pathlib import Path

from shapely import make_valid
from shapely.geometry import MultiLineString, MultiPolygon, Polygon, box, mapping, shape
from shapely.ops import transform, unary_union
from pyproj import Transformer


DISPLAY_MIN_COMPONENT_AREA_M2 = 25_000
_project_display_area = Transformer.from_crs("EPSG:4326", "EPSG:32618", always_xy=True).transform


def omit_tiny_display_components(geometry):
    """Suppress tiny detached overlay shapes only; never edit analytical inputs."""
    parts = list(geometry.geoms) if geometry.geom_type == "MultiPolygon" else [geometry]
    areas = [transform(_project_display_area, part).area for part in parts]
    largest = max(range(len(parts)), key=areas.__getitem__)
    retained = [part for index, part in enumerate(parts)
                if index == largest or areas[index] >= DISPLAY_MIN_COMPONENT_AREA_M2]
    return (MultiPolygon(retained) if len(retained) > 1 else retained[0], len(parts) - len(retained))


@lru_cache(maxsize=4)
def city_partition(path, signature=None):
    source = json.loads(Path(path).read_text())
    polygons = []
    for feature in source["features"]:
        geometry = shape(feature["geometry"])
        if not geometry.is_valid:
            geometry = make_valid(geometry)
        if geometry.geom_type not in {"Polygon", "MultiPolygon"} or geometry.is_empty:
            raise ValueError("NYC geography contains a non-polygon feature.")
        polygons.append(geometry)
    if not polygons:
        raise ValueError("NYC geography is empty.")
    # Cartographic simplification only; analytical tract geometry remains untouched.
    city = unary_union(polygons).simplify(.00008, preserve_topology=True)
    city, tiny_components = omit_tiny_display_components(city)
    parts = list(city.geoms) if city.geom_type == "MultiPolygon" else [city]
    # Sub-hectare internal slivers are tract stitching artifacts, not useful city-mask detail.
    # Retain larger holes; never alter analytical source geometry.
    removed = sum(Polygon(ring).area < .000001 for part in parts for ring in part.interiors)
    parts = [Polygon(part.exterior, [ring for ring in part.interiors if Polygon(ring).area >= .000001]) for part in parts]
    city = MultiPolygon(parts) if len(parts) > 1 else parts[0]
    # Internal tract seams are not city limits; retain only exterior outline rings.
    outline = MultiLineString([part.exterior.coords for part in parts])
    context = box(-75.5, 39.8, -72.5, 41.6)
    if not context.covers(city):
        raise ValueError("NYC geography extends beyond the supported map context.")
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"kind": "city"}, "geometry": mapping(city)},
        {"type": "Feature", "properties": {"kind": "outside"}, "geometry": mapping(context.difference(city))},
        {"type": "Feature", "properties": {"kind": "outline"}, "geometry": mapping(outline)},
    ], "meta": {"basis": "Union of integrated 2020 NYC census tract boundaries",
                 "tract_count": len(polygons), "geography_vintage": "2020",
                 "display_seams_removed": removed,
                 "display_components_removed": tiny_components,
                 "display_min_component_area_m2": DISPLAY_MIN_COMPONENT_AREA_M2,
                 "cartographic_only": True}}


@lru_cache(maxsize=4)
def borough_boundaries(path, signature=None):
    """All five boroughs from complete tract geometry, independent of filtering."""
    names = {"005": "Bronx", "047": "Brooklyn", "061": "Manhattan", "081": "Queens", "085": "Staten Island"}
    groups = {name: [] for name in names.values()}
    source = json.loads(Path(path).read_text())
    for feature in source["features"]:
        props = feature.get("properties", {})
        geoid = str(props.get("geoid") or props.get("GEOID") or "")
        name = names.get(geoid[2:5])
        if not name:
            raise ValueError("Tract is missing a supported NYC county GEOID")
        geometry = shape(feature["geometry"])
        if not geometry.is_valid:
            geometry = make_valid(geometry)
        if geometry.is_empty or geometry.geom_type not in {"Polygon", "MultiPolygon"}:
            raise ValueError("Invalid borough source polygon")
        groups[name].append(geometry)
    features = []
    for name, polygons in groups.items():
        if not polygons:
            raise ValueError(f"Borough geography is incomplete: {name}")
        geometry = unary_union(polygons).simplify(.00008, preserve_topology=True)
        geometry, removed = omit_tiny_display_components(geometry)
        features.append({"type": "Feature", "properties": {"borough": name, "tract_count": len(polygons)},
                         "geometry": mapping(geometry), "bbox": list(geometry.bounds),
                         "display_components_removed": removed})
    return {"type": "FeatureCollection", "features": features,
            "meta": {"basis": "Union of integrated 2020 census tracts by county", "cartographic_only": True}}
