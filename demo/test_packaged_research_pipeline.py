"""Portable model checks that require no private master, accounts or training rows."""
import csv
import json
import unittest

from research_pipeline import ROOT, digest, rank
from survival_inference import PACKAGED_CONFIG, model_state


class PackagedResearchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine, cls.status = model_state(PACKAGED_CONFIG, '2026-11-05')
        if cls.engine is None:
            raise AssertionError(cls.status)
        cls.directory = PACKAGED_CONFIG.parent

    def test_all_runtime_inputs_are_included_and_pinned(self):
        release = json.loads((self.directory / 'release_manifest.json').read_text())
        self.assertFalse(release['training_rows_included'])
        self.assertFalse(release['private_accounts_included'])
        self.assertEqual(digest(self.directory / 'bundle.json'), release['bundle_sha256'])
        self.assertEqual(digest(PACKAGED_CONFIG), release['configuration_sha256'])
        for name, item in release['files'].items():
            path = ROOT / name
            self.assertTrue(path.is_relative_to(self.directory))
            self.assertEqual(digest(path), item['sha256'])
        for item in self.engine.bundle['sources'].values():
            self.assertTrue((ROOT / item['path']).is_relative_to(self.directory))

    def test_public_aggregate_columns_contain_no_restaurant_identity(self):
        for path in self.directory.rglob('*.csv'):
            with path.open(newline='') as stream:
                columns = next(csv.reader(stream))
            self.assertTrue(set(columns).isdisjoint({
                'camis', 'business_id', 'name', 'address', 'email', 'phone', 'password',
                'open_date', 'close_date', 'outcome_status'}), path)

    def test_native_inference_and_original_price_free_ranking(self):
        rows = [{'geoid': '36061006200'}, {'geoid': '36061000900'}]
        predictions = self.engine.predict(rows)
        self.assertEqual(set(predictions), {r['geoid'] for r in rows})
        for prediction in predictions.values():
            self.assertEqual(prediction['target'], 'archive_persistence_proxy')
            self.assertFalse(prediction['verified_business_survival'])
        def locations():
            return [dict(r, opportunity=50, latitude=40.74, longitude=-73.98,
                         assessment_policy={'recommendation_eligible': True}) for r in rows]
        output, status = rank(locations(), predictions, dict(self.status), 'korean',
                              self.engine.paths['cuisine_scores'],
                              self.engine.paths['general_cuisine_scores'])
        self.assertEqual(status['ranking_weights'], {'survival': .6, 'cuisine_gap': .4})
        for row in output:
            components = row['ranking_components']
            self.assertFalse(components['guest_price_used'])
            self.assertEqual(row['opportunity'], round(100 * (
                .6 * components['survival_percentile'] + .4 * components['cuisine_gap']), 2))


if __name__ == '__main__':
    unittest.main(verbosity=2)
