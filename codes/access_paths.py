"""Resolve paths in a published customer-access bundle after moving the data tree."""
from pathlib import Path


DATA_ROOT = Path(__file__).resolve().parents[1] / "data"


def bundle_path(value):
    path = Path(value)
    if path.is_absolute() and not path.exists():
        for parent in path.parents:
            if parent.name == "data":
                relative = path.relative_to(parent)
                if ".." not in relative.parts:
                    return DATA_ROOT / relative
                break
    return path


def access_manifest(directory):
    import json
    manifest = json.loads((directory / "manifest.json").read_text())
    for name in ("master", "listings"):
        record = manifest["sources"][name]
        record["path"] = str(bundle_path(record["path"]))
    return manifest
