"""Resolve paths in a published customer-access bundle after moving the data tree."""
from pathlib import Path, PurePosixPath, PureWindowsPath

DATA_ROOT = Path(__file__).resolve().parents[1] / "data"


def bundle_path(value):
    path = Path(value)
    portable = PurePosixPath(str(value).replace('\\', '/'))
    absolute = path.is_absolute() or portable.is_absolute() or PureWindowsPath(value).is_absolute()
    if absolute:
        for index in range(len(portable.parts) - 1, -1, -1):
            if portable.parts[index] == "data":
                relative = portable.parts[index + 1:]
                if ".." not in relative:
                    relocated = DATA_ROOT.joinpath(*relative)
                    if relocated.exists() or not path.exists():
                        return relocated
                break
    return path if absolute else DATA_ROOT.parent / path


def access_manifest(directory):
    import json
    manifest = json.loads((directory / "manifest.json").read_text())
    for name in ("master", "listings"):
        record = manifest["sources"][name]
        record["path"] = str(bundle_path(record["path"]))
    return manifest
