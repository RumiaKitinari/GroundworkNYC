"""Fetch BLS price references explicitly; never called by an application request."""
import argparse
import hashlib
import json
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.request import Request, urlopen
from menu_data import ROOT, SPECS


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", type=Path, help="Rebuild from a saved BLS response")
    args = parser.parse_args()
    today = datetime.now(ZoneInfo("America/New_York")).date()
    folder = ROOT / "prices"
    folder.mkdir(parents=True, exist_ok=True)
    if args.offline:
        raw = args.offline.read_bytes()
    else:
        payload = json.dumps({"seriesid": list(SPECS), "startyear": str(today.year), "endyear": str(today.year)}).encode()
        request = Request("https://api.bls.gov/publicAPI/v2/timeseries/data/", data=payload, headers={"Content-Type": "application/json"})
        with urlopen(request, timeout=45) as response: raw = response.read(5_000_000)
    data = json.loads(raw)
    if data.get("status") != "REQUEST_SUCCEEDED": raise ValueError(data.get("message", "BLS request failed"))
    sha = hashlib.sha256(raw).hexdigest()
    raw_path = folder / f"bls_{sha[:16]}.json"
    raw_path.write_bytes(raw)
    items = []
    for series in data["Results"]["series"]:
        key = series["seriesID"]
        if key not in SPECS: continue
        observations = [v for v in series["data"] if v["period"] in {f"M{i:02}" for i in range(1, 13)} and v["value"] not in {"-", ""}]
        if not observations: continue
        latest = max(observations, key=lambda v: (v["year"], v["period"]))
        price = float(latest["value"])
        if price <= 0: continue
        name, unit, _ = SPECS[key]
        items.append({"series_id": key, "name": name, "price": price, "source_unit": unit,
                      "period": f"{latest['year']}-{latest['period'][1:]}", "geography": "U.S. city average",
                      "price_type": "Retail average", "source_url": f"https://data.bls.gov/timeseries/{key}",
                      "snapshot_sha256": sha})
    if not items: raise ValueError("No usable prices; previous snapshot retained")
    output = {"downloaded_on": today.isoformat(), "raw_file": raw_path.name, "raw_sha256": sha, "items": items,
              "limitations": "Retail references only; individual series may have different observation months. No NYC supplier-price or popularity claim."}
    temp = folder / "bls_benchmarks.tmp"
    temp.write_text(json.dumps(output, indent=2) + "\n")
    temp.replace(folder / "bls_benchmarks.json")
    print(json.dumps({"prices": len(items), "snapshot": str(folder / "bls_benchmarks.json"), "periods": sorted({r["period"] for r in items})}))


if __name__ == "__main__": main()
