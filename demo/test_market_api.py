import csv
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch

import app
from test_scoring import tract


class MarketApiTests(unittest.TestCase):
    def setUp(self):
        self.package = {
            "tracts": [{"geoid": "36061000100", "tract_label": "1", "nta_code": "MN01", "nta_name": "Test Market"}],
            "restaurants": [
                {"camis": "1", "geoid": "36061000100", "nta": "MN01", "active_establishment": "true", "dba": "Korean Kitchen", "building": "12", "street": "MAIN ST", "cuisine_description": "Korean"},
                {"camis": "2", "geoid": "36061000100", "nta": "MN01", "active_establishment": "true", "dba": "Other Cafe", "cuisine_description": "Coffee/Tea"},
                {"camis": "1", "geoid": "36061000100", "nta": "MN01", "active_establishment": "true", "dba": "Korean Kitchen", "cuisine_description": "Korean"},
                {"camis": "3", "geoid": "36061000200", "nta": "MN01", "active_establishment": "true", "dba": "Nearby Korean", "cuisine_description": "Korean"},
                {"camis": "4", "geoid": "36061000100", "nta": "MN01", "active_establishment": "false", "dba": "Closed", "cuisine_description": "Korean"},
            ],
        }

    def test_competition_uses_active_deduplicated_records(self):
        with patch.object(app, "integrated_package", return_value=self.package), app.app.test_client() as client:
            response = client.get("/api/locations/36061000100/competition?cuisine=korean")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["tract_restaurant_count"], 2)
        self.assertEqual(response.json["tract_same_cuisine_count"], 1)
        self.assertEqual(response.json["neighborhood_same_cuisine_count"], 2)
        self.assertEqual(response.json["restaurants"][0]["name"], "Korean Kitchen")

    def test_evaluation_api_passes_historical_feature_set(self):
        with patch.object(app, "integrated_package", return_value={}), \
                patch.object(app, "run_evaluation", return_value={"status": "needs_verified_outcomes"}) as run, \
                app.app.test_client() as client:
            response = client.post("/api/evaluation/run", json={"target": "continued_operation",
                "feature_set": "historical_core", "cutoff": "2025-06-01"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(run.call_args.kwargs["feature_set"], "historical_core")
        self.assertEqual(run.call_args.kwargs["validation_mode"], "temporal_spatial")

    def test_restaurant_map_deduplicates_and_bounds_points(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            entities = directory / "entities"
            entities.mkdir()
            with (entities / "current_restaurants.csv").open("w", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=["camis", "active_establishment", "latitude", "longitude",
                                                           "dba", "building", "street", "boro", "zipcode", "cuisine_description"])
                writer.writeheader()
                writer.writerow({"camis": "1", "active_establishment": "True", "latitude": "40.7", "longitude": "-73.9",
                                 "dba": "Korean Kitchen", "building": "12", "street": "Main St", "boro": "Queens",
                                 "zipcode": "11101", "cuisine_description": "Korean"})
                writer.writerow({"camis": "1", "active_establishment": "True", "latitude": "40.7", "longitude": "-73.9"})
                writer.writerow({"camis": "2", "active_establishment": "False", "latitude": "40.7", "longitude": "-73.9"})
                writer.writerow({"camis": "3", "active_establishment": "True", "latitude": "0", "longitude": "0"})
            with patch.object(app, "CURRENT_DATA_LINK", directory), app.app.test_client() as client:
                response = client.get("/api/map/restaurants")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["meta"]["mapped"], 1)
            self.assertEqual(response.json["meta"]["excluded"]["duplicate_identifier"], 1)
            self.assertEqual(response.json["features"][0]["properties"]["address"], "12 Main St, Queens, 11101")

    def test_invalid_location_and_cuisine_are_rejected(self):
        with patch.object(app, "integrated_package", return_value=self.package), app.app.test_client() as client:
            self.assertEqual(client.get("/api/locations/not-a-geoid/competition").status_code, 400)
            self.assertEqual(client.get("/api/locations/36061000100/competition?cuisine=unknown").status_code, 400)
            self.assertEqual(client.get("/api/locations/36061000999/competition").status_code, 404)

    def test_source_register_uses_catalog_values(self):
        catalog = {"sources": [{"source": "Example Transit", "vintage": "2025", "native_grain": "Station",
                                "purpose": "access", "coverage": "one week", "url": "https://example.com/source"}]}
        with patch.object(app, "integrated_package", return_value=catalog):
            sources = app.data_feeds()
        self.assertEqual(sources[0]["coverage"], "one week")
        self.assertEqual(sources[0]["url"], "https://example.com/source")
        self.assertNotIn("signal", sources[0])

    def test_concept_image_manifest_only_lists_known_images(self):
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as private:
            for name in ("korean.jpg", "unknown.jpg"):
                (Path(folder) / name).touch()
            (Path(private) / "steakhouse.png").write_bytes(b"test")
            with patch.object(app, "CONCEPT_IMAGE_DIR", Path(folder)), patch.object(app, "PRIVATE_CONCEPT_IMAGE_DIR", Path(private)), app.app.test_client() as client:
                response = client.get("/api/concepts/images")
                image = client.get("/api/concepts/image/steakhouse.png")
                rejected = client.get("/api/concepts/image/unknown.jpg")
                image.close()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["images"], {
            "korean": "/static/images/concepts/korean.jpg",
            "steakhouse": "/api/concepts/image/steakhouse.png",
        })
        self.assertEqual(image.status_code, 200)
        self.assertEqual(rejected.status_code, 404)

    def test_source_limitations_reflect_loaded_listing_fields(self):
        values = app.unsupported_values([{"lead_type": "listing", "transaction": "lease", "asking_rent": 12000, "image": "https://example.com/photo.jpg"}])
        self.assertNotIn("Current Lease Asking Rent", values)
        self.assertNotIn("Listing Photos", values)
        self.assertIn("Current Sale Asking Price", values)

    def test_saved_location_can_be_returned_outside_top_ranking(self):
        all_rows = app.tuned_locations("restaurant", 18000, limit=None)
        saved_id = all_rows[-1]["id"]
        with app.app.test_client() as client:
            response = client.get(f"/api/dashboard?profile=restaurant&rent_cap=18000&saved_id={saved_id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.json["saved_locations"]], [saved_id])
        self.assertNotIn(saved_id, [row["id"] for row in response.json["locations"]])

    def install_market_fixture(self, directory):
        row = tract("36061002500", borough="Manhattan", tract_label="25",
                    eligible_for_location_screening="true", centroid_latitude="40.71", centroid_longitude="-73.99")
        (directory / "entities").mkdir()
        with (directory / "master_tract_features.csv").open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=row)
            writer.writeheader()
            writer.writerow(row)
        for name in ["entities/current_restaurants", "entities/current_storefronts",
                     "entities/subway_stations_weekly_activity", "source_catalog", "feature_readiness"]:
            (directory / (name + ".csv")).write_text("geoid\n")
        self.enterContext(patch.object(app, "integrated_directory", return_value=directory))
        self.enterContext(patch.object(app, "LISTINGS_PATH", directory / "verified_properties.csv"))
        self.enterContext(patch.object(app, "SYNTHETIC_PROPERTIES_PATH", directory / "synthetic_properties.csv"))

    def test_dashboard_keeps_reported_rent_separate_from_listings(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.install_market_fixture(Path(folder))
        benchmark = {"reported_median_monthly_rent_psf": 5.25}
        source = {"status": "available", "source_url": "https://example.test/rent", "reporting_year": 2024,
                  "tracts_with_reported_median": 2, "by_geoid": {"36061002500": benchmark, "36061009999": benchmark}}
        with patch.object(app, "load_rent_benchmarks", return_value=source), app.app.test_client() as client:
            response = client.get("/api/dashboard?profile=restaurant&rent_cap=18000")
        self.assertEqual(response.status_code, 200)
        benchmarks = response.json["rent_benchmarks"]
        self.assertEqual(benchmarks["reporting_year"], 2024)
        self.assertEqual(benchmarks["tracts_with_reported_median"], 2)
        self.assertEqual(benchmarks["by_geoid"], {"36061002500": benchmark})

    def test_public_opportunity_is_source_linked_but_not_confirmed(self):
        with tempfile.TemporaryDirectory() as folder:
            self.install_market_fixture(Path(folder))
            row = {"listing_id": "test-public-store", "geoid": "36061002500", "transaction": "lease",
                   "asking_rent_monthly": "11314.5", "source_type": "official_public_page",
                   "source_url": "https://example.test/lease", "checked_at": app.date.today().isoformat(),
                   "availability": "Confirm With NYCHA"}
            target = Path(folder) / "public_opportunities.csv"
            with target.open("w", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=row)
                writer.writeheader()
                writer.writerow(row)
            with patch.object(app, "LISTINGS_PATH", Path(folder) / "verified_properties.csv"), app.app.test_client() as client:
                response = client.get("/api/dashboard?profile=restaurant&rent_cap=18000&deal_type=lease")
                bar = client.get("/api/dashboard?profile=bar&rent_cap=18000&deal_type=lease")
                self.assertEqual(bar.status_code, 200)
                self.assertNotIn(row["listing_id"], {item["id"] for item in bar.json["properties"]})
        self.assertEqual(response.status_code, 200)
        nycha = next(row for row in response.json["properties"] if row["id"] == "test-public-store")
        self.assertEqual(nycha["asking_rent"], 11314.5)
        self.assertEqual(nycha["price_label"], "$11,314.50/Month")
        self.assertEqual(nycha["geoid"], "36061002500")
        self.assertEqual(nycha["source_type"], "official_public_page")
        self.assertIn("Confirm With NYCHA", nycha["availability"])
        self.assertEqual(nycha["image"], "")
        self.assertIn("Confirmed Property Availability", response.json["meta"]["unsupported_values"])

if __name__ == "__main__":
    unittest.main()
