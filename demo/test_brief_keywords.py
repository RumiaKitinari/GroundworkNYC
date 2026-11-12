import unittest
from scoring import resolve_concept
from app import app


class BriefKeywordTests(unittest.TestCase):
    def test_supported_phrases_flow_to_structured_fields(self):
        result = resolve_concept({"concept_name": "Korean café", "description": "Plant-based breakfast for office workers in Queens, near the subway with outdoor seating"})
        self.assertEqual(result["profile"], "coffee")
        self.assertEqual(result["concept"]["cuisine"], "korean")
        self.assertEqual(result["concept"]["dietary"], "vegan")
        self.assertEqual(result["concept"]["audience"], "workers")
        self.assertEqual(result["concept"]["daypart"], "morning")
        self.assertEqual(result["borough"], "Queens")
        self.assertIn("Outdoor seating", result["context_preferences"])
        self.assertIn("Near transit", result["context_preferences"])

    def test_explicit_choices_win_over_keyword_inferences(self):
        result = resolve_concept({"concept_name": "Korean café", "description": "Breakfast for office workers in Queens",
            "cuisine":"italian", "profile":"fine_dining", "service_style":"fine_dining", "audience":"destination",
            "daypart":"evening", "borough":"Brooklyn", "dietary":"kosher"})
        self.assertEqual(result["borough"], "Brooklyn")
        self.assertEqual(result["profile"], "fine_dining")
        self.assertEqual(result["concept"]["cuisine"], "italian")
        self.assertEqual(result["concept"]["audience"], "destination")
        self.assertEqual(result["concept"]["daypart"], "evening")
        self.assertEqual(result["concept"]["dietary"], "kosher")

    def test_explicit_anywhere_does_not_become_text_location(self):
        result = resolve_concept({"concept_name":"Restaurant", "description":"Inspired by Queens", "borough":""})
        self.assertEqual(result["borough"], "")

    def test_negation_and_word_boundaries_do_not_create_constraints(self):
        result = resolve_concept({"concept_name":"Mexican Restaurant", "description":"Not vegan. No outdoor seating. Not in Manhattan. A barista serves breakfast."})
        self.assertEqual(result["concept"]["dietary"], "none")
        self.assertEqual(result["profile"], "restaurant")
        self.assertEqual(result["borough"], "")
        self.assertNotIn("Outdoor seating", result["context_preferences"])
        self.assertNotEqual(resolve_concept({"concept_name":"Thai restaurant", "description":"a chair and repair counter"})["profile"], "bar")

    def test_dietary_options_are_not_a_dietary_only_identity(self):
        result = resolve_concept({"concept_name":"Italian bistro", "description":"Vegan options and gluten-free options"})
        self.assertEqual(result["concept"]["dietary"], "none")
        self.assertIn("Dietary options", result["context_preferences"])

    def test_multi_cuisine_or_borough_is_not_arbitrarily_chosen(self):
        result = resolve_concept({"concept_name":"French Italian restaurant", "description":"Brooklyn or Queens"})
        self.assertEqual(result["concept"]["cuisine"], "any")
        self.assertEqual(result["borough"], "")
        self.assertEqual(set(result["ambiguities"]["borough"]), {"Brooklyn", "Queens"})

    def test_multiple_trading_periods_resolve_to_all_day(self):
        result = resolve_concept({"concept_name":"Indian bistro", "description":"Breakfast, lunch and dinner"})
        self.assertEqual(result["concept"]["daypart"], "all_day")

    def test_style_names_do_not_become_location_filters(self):
        result = resolve_concept({"concept_name":"Brooklyn-style pizzeria", "description":"in the Bronx"})
        self.assertEqual(result["borough"], "Bronx")
        self.assertEqual(result["concept"]["cuisine"], "pizza")

    def test_useful_aliases(self):
        for description, expected in (("BBQ", "barbecue"), ("sushi", "japanese"), ("bubble tea", "coffee_tea"), ("taqueria", "mexican"), ("bánh mì", "vietnamese")):
            with self.subTest(description=description):
                self.assertEqual(resolve_concept({"description":description})["concept"]["cuisine"], expected)

    def test_api_preview_uses_the_same_resolver(self):
        values = {"concept_name":"Vegan Mexican café", "description":"Lunch for nearby workers in Queens, with a patio"}
        with app.test_client() as client:
            response = client.post('/api/concepts/resolve', json=values)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, resolve_concept(values))
        self.assertIn("Outdoor seating", response.json["context_preferences"])
