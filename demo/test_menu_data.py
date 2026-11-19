import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import menu_data
from app import app
from workspace_schema import valid_plans


class RecipeDataTests(unittest.TestCase):
    def tearDown(self):
        menu_data.recipes.cache_clear()

    def test_fraction_units_and_unknown_quantities(self):
        row=menu_data.ingredient_line("1 ½ pounds tomatoes")
        self.assertEqual(row, {"name":"tomatoes","quantity":1.5,"unit":"pounds","unit_cost":""})
        self.assertEqual(menu_data.ingredient_line("1/2 kg white rice")["quantity"], .5)
        self.assertEqual(menu_data.ingredient_line("1½ cups flour")["quantity"], 1.5)
        self.assertEqual(menu_data.ingredient_line("2 large eggs")["unit"], "each")
        self.assertEqual(menu_data.ingredient_line("3 eggs")["name"], "eggs")
        for text in ("1–2 eggs", "1 to 2 eggs", "Salt to taste", "1 or 2 eggs"):
            self.assertEqual(menu_data.ingredient_line(text)["quantity"], "")

    def test_recipe_checksum_and_conservative_yield(self):
        row={"recipe_data":{"url":"https://en.wikibooks.org/wiki/Cookbook:Example","title":"Example",
             "infobox":{"servings":"4–6","category":"/wiki/Category:Soup_recipes"},
             "text_lines":[{"text":"1 kg tomatoes","section":"Ingredients","line_type":"ul"},
                           {"text":"Cook ingredients.","section":"Procedure","line_type":"ol"}]}}
        raw=json.dumps([row]).encode()
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"source.json";path.write_bytes(raw)
            with patch.object(menu_data,"RECIPE_PATH",path),patch.object(menu_data,"RECIPE_SHA",hashlib.sha256(raw).hexdigest()):
                library=menu_data.recipes();self.assertEqual(len(library),1)
                recipe=next(iter(library.values()))
                self.assertEqual(recipe["cost_template"]["portions"], "")
                self.assertEqual(recipe["section"], "Starters")
                self.assertEqual(recipe["license"], "CC BY-SA 4.0")
                self.assertEqual(recipe["cost_template"]["lines"][0]["unit_cost"], "")
                self.assertEqual(menu_data.search_recipes("tomatoes")["total"],1)
                menu_data.recipes.cache_clear();path.write_text("[]")
                with self.assertRaises(ValueError):menu_data.recipes()

    def test_retail_conversions_and_no_density_guess(self):
        refs={"items":[{"series_id":"APU0000701111","price":.45359237},
                       {"series_id":"APU0000708111","price":2.4},
                       {"series_id":"APU0000709112","price":3.785411784}]}
        with patch.object(menu_data,"price_rows",return_value=refs):
            self.assertAlmostEqual(menu_data.benchmark_for("flour","g")["unit_cost"], .001)
            self.assertAlmostEqual(menu_data.benchmark_for("eggs","each")["unit_cost"], .2)
            self.assertAlmostEqual(menu_data.benchmark_for("whole milk","ml")["unit_cost"], .001)
            for name,unit in (("flour","cup"),("eggs","kg"),("almond flour","g"),("tomato paste","lb"),("whole milk","g"),("tomatoes, canned","lb")):
                self.assertIsNone(menu_data.benchmark_for(name,unit))

    def test_api_contracts_fail_clearly(self):
        with app.test_client() as client:
            self.assertEqual(client.get("/api/menu/recipes?q="+"x"*81).status_code,400)
            self.assertEqual(client.get("/api/menu/recipes?offset=-1").status_code,400)
            self.assertEqual(client.post("/api/menu/price-benchmarks",json={"lines":[{}]}).status_code,400)
            with patch.object(menu_data,"recipes",return_value={}):
                self.assertEqual(client.get("/api/menu/recipes/wikibooks:missing").status_code,404)
            with patch.object(menu_data,"benchmark_for",side_effect=OSError):
                self.assertEqual(client.post("/api/menu/price-benchmarks",json={"lines":[{"name":"flour","unit":"g"}]}).status_code,503)

    def test_workspace_preserves_and_validates_provenance(self):
        url="https://en.wikibooks.org/wiki/Cookbook:Example"
        source={"id":"wikibooks:"+hashlib.sha256(url.encode()).hexdigest()[:20],"url":url}
        ref={"series_id":"APU0000701111","period":"2026-10","unit":"g","unit_cost":.001,"snapshot_sha256":"a"*64,"ingredient_name":"flour"}
        detail={"recipe_source":source,"recipe":{"portions":2,"waste_pct":0,"lines":[{"name":"flour","quantity":200,"unit":"g","unit_cost":.001}]},"price_sources":{"0":ref}}
        plan={"menu_details":{"example":detail}}
        self.assertTrue(valid_plans({"key":plan}))
        ref["ingredient_name"]="almond flour";self.assertFalse(valid_plans({"key":plan}))
        ref["ingredient_name"]="flour";ref["unit_cost"]=True;self.assertFalse(valid_plans({"key":plan}))
        ref["unit_cost"]=.001;source["url"]="https://example.org/";self.assertFalse(valid_plans({"key":plan}))

    def test_price_snapshot_must_match_raw_observation(self):
        raw=json.dumps({"Results":{"series":[{"seriesID":"APU0000701111","data":[{"year":"2026","period":"M10","value":"0.536"}]}]}}).encode()
        sha=hashlib.sha256(raw).hexdigest()
        row={"series_id":"APU0000701111","price":.536,"source_unit":"lb","period":"2026-10","snapshot_sha256":sha}
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp);(folder/"raw.json").write_bytes(raw)
            path=folder/"prices.json"
            payload={"raw_file":"raw.json","raw_sha256":sha,"items":[row]}
            path.write_text(json.dumps(payload))
            with patch.object(menu_data,"PRICE_PATH",path):
                self.assertEqual(menu_data.price_rows()["items"][0]["price"],.536)
                row["price"]=.9;path.write_text(json.dumps(payload))
                with self.assertRaises(ValueError):menu_data.price_rows()
                row["price"]=.536;path.write_text(json.dumps(payload));(folder/"raw.json").write_text("{}")
                with self.assertRaises(ValueError):menu_data.price_rows()

    @unittest.skipUnless(menu_data.RECIPE_PATH.exists(),"Local recipe snapshot not installed")
    def test_installed_library_has_no_default_costs(self):
        rows=menu_data.recipes()
        self.assertGreater(len(rows),3000)
        self.assertTrue(all(v["source_url"].startswith("https://en.wikibooks.org/wiki/Cookbook:") for v in rows.values()))
        self.assertTrue(all(line["unit_cost"]=="" for v in rows.values() for line in v["cost_template"]["lines"]))


if __name__=="__main__":unittest.main()
