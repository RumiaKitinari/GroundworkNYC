"""Real-artifact local integration checks; no synthetic models are published."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import app
from research_pipeline import ROOT, digest
from survival_inference import PACKAGED_CONFIG, model_state


class LocalTwoStageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = PACKAGED_CONFIG
        if not cls.config.is_file() or 'research_bundle' not in json.loads(cls.config.read_text()):
            raise unittest.SkipTest('Requires the explicitly connected local research bundle')
        cls.client = app.app.test_client()
        cls.query = '/api/dashboard?profile=restaurant&service_style=casual&cuisine=korean&rent_cap=18000&price_mode=exact'

    def setUp(self):
        active = patch.dict(app.app.config, SURVIVAL_CONFIG=str(self.config))
        active.start()
        self.addCleanup(active.stop)

    def response(self, extra='&average_check=35'):
        response = self.client.get(self.query + extra)
        self.assertEqual(response.status_code, 200, response.get_json().get('error'))
        return response.get_json()

    def test_real_artifact_is_connected_and_remains_explicitly_proxy(self):
        data = self.response()
        status = data['survival_model']
        self.assertEqual(status['status'], 'available')
        self.assertEqual(status['ranking_mode'], 'survival_cuisine_gap')
        self.assertEqual(status['source_type'], 'audited_archive_proxy_aft')
        self.assertFalse(status['verified_business_survival'])
        self.assertFalse(data['customer_access_model'].get('ranking_changed', False))
        self.assertEqual(data['scoring']['weights'], {'survival': .6, 'cuisine_gap': .4})
        self.assertEqual(self.client.get('/api/models/survival').json['ranking_mode'], 'survival_cuisine_gap')

    def test_guest_price_changes_neither_scores_nor_default_property_order(self):
        baseline = None
        for price in [18, 35, 65]:
            data = self.response('&average_check=' + str(price))
            snapshot = ([(r['id'], r['opportunity'], r['ranking_components']) for r in data['locations']],
                        [(r['id'], r['fit_score']) for r in data['properties'] if r['lead_type'] != 'registry_record'])
            if baseline is not None:
                self.assertEqual(snapshot, baseline)
            baseline = snapshot

    def test_exact_60_40_components_reach_locations_and_properties(self):
        data = self.response()
        for row in data['locations'] + data['property_locations']:
            c = row['ranking_components']
            expected = round(100 * (.6 * c['survival_percentile'] + .4 * c['cuisine_gap']), 2)
            self.assertEqual(row['opportunity'], expected)
            self.assertFalse(c['guest_price_used'])
        properties = [r for r in data['properties'] if r['lead_type'] != 'registry_record']
        self.assertTrue(properties)
        self.assertEqual([r['fit_score'] for r in properties], sorted([r['fit_score'] for r in properties], reverse=True))
        for row in properties:
            c = row['ranking_components']
            self.assertEqual(row['location_score'], round(100 * (.6 * c['survival_percentile'] + .4 * c['cuisine_gap']), 2))

    def test_borough_and_budget_are_applied_without_relaxation(self):
        data = self.response('&average_check=35&borough=Queens')
        self.assertTrue(data['locations'])
        self.assertTrue(all(r['borough'] == 'Queens' for r in data['locations']))
        self.assertTrue(all(r['borough'] == 'Queens' for r in data['properties']))
        for row in data['properties']:
            if row['transaction'] == 'lease':
                self.assertLessEqual(row['asking_rent'], 18000)
        self.assertFalse(data['property_search']['constraints_relaxed'])

    def test_historical_feature_provenance_not_future_or_current_master(self):
        prediction = self.response()['locations'][0]['survival']
        self.assertEqual(prediction['feature_transform'], 'log1p')
        self.assertEqual(len(prediction['features']), 4)
        for evidence in prediction['provenance']:
            if evidence.get('available_on'):
                self.assertLessEqual(evidence['available_on'], prediction['prediction_date'])

    def test_missing_gap_does_not_silently_replace_requested_model(self):
        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / 'config.json'
            value = json.loads(self.config.read_text())
            value['cuisine_scores'] = str(Path(folder) / 'missing.csv')
            config.write_text(json.dumps(value))
            with patch.dict(app.app.config, SURVIVAL_CONFIG=str(config)):
                response = self.client.get(self.query)
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.json['decision_status'], 'two_stage_unavailable')
            self.assertEqual(response.json['locations'], [])

    def test_corrupt_native_artifact_reference_fails_closed(self):
        with tempfile.TemporaryDirectory() as folder:
            original = json.loads(self.config.read_text())
            bundle = json.loads((ROOT / original['research_bundle']).read_text())
            bundle['sources']['model']['sha256'] = '0' * 64
            altered = Path(folder) / 'bundle.json'
            altered.write_text(json.dumps(bundle))
            config = Path(folder) / 'config.json'
            original['research_bundle'] = str(altered)
            config.write_text(json.dumps(original))
            self.assertEqual(model_state(config)[1]['status'], 'invalid_artifact')
            with patch.dict(app.app.config, SURVIVAL_CONFIG=str(config)):
                self.assertEqual(self.client.get(self.query).status_code, 503)

    def test_advisor_snapshot_uses_the_same_price_independent_research_ranking(self):
        from werkzeug.datastructures import MultiDict

        expected = [(row['id'], row['opportunity']) for row in self.response()['locations']]
        for price in ['18', '65']:
            args = MultiDict({'cuisine': 'korean', 'profile': 'restaurant', 'service_style': 'casual',
                              'price_mode': 'exact', 'average_check': price})
            with app.app.test_request_context('/'):
                response = app._dashboard(args, advisor_snapshot=True)
            self.assertEqual(response.status_code, 200)
            snapshot = response.get_json()
            self.assertEqual(snapshot['scoring']['ranking_mode'], 'survival_cuisine_gap')
            self.assertEqual([(row['id'], row['opportunity']) for row in snapshot['locations'][:35]], expected)

    def test_compact_transport_keeps_rankings_and_restores_exact_area_evidence(self):
        full = self.response()
        query = self.query + '&average_check=35'
        summary = self.client.get(query + '&view=summary').get_json()
        self.assertEqual(summary['comparison'], full['comparison'])
        self.assertEqual(summary['property_search'], full['property_search'])
        for key in ['locations', 'properties']:
            self.assertEqual([row['id'] for row in summary[key]], [row['id'] for row in full[key]])
        target = next(row for row in summary['property_locations'] if not row['_details_loaded'])
        response = self.client.get('/api/dashboard/details/' + target['id'] + '?' + query.split('?', 1)[1]
                                   + '&release_id=' + summary['meta']['release_id'])
        self.assertEqual(response.status_code, 200)
        restored = response.get_json()['location']
        self.assertTrue(restored.pop('_details_loaded'))
        original = next(row for row in full['property_locations'] if row['id'] == target['id'])
        self.assertEqual(restored, original)
        stale = self.client.get('/api/dashboard/details/' + target['id'] + '?release_id=old')
        self.assertEqual(stale.status_code, 409)

    def test_advisor_ranker_never_substitutes_screening_for_a_missing_research_gap(self):
        from werkzeug.datastructures import MultiDict

        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / 'config.json'
            value = json.loads(self.config.read_text())
            value['cuisine_scores'] = str(Path(folder) / 'missing.csv')
            config.write_text(json.dumps(value))
            with patch.dict(app.app.config, SURVIVAL_CONFIG=str(config)):
                inputs = app.dashboard_inputs(MultiDict({'cuisine': 'korean'}))
                rows, status, _ = app.rank_locations(inputs, app.integrated_package())
                self.assertEqual(rows, [])
                self.assertNotEqual(status['ranking_mode'], 'survival_cuisine_gap')
                with app.app.test_request_context('/'):
                    response, code = app._dashboard(MultiDict({'cuisine': 'korean'}), advisor_snapshot=True)
                self.assertEqual(code, 503)
                self.assertEqual(response.get_json()['decision_status'], 'two_stage_unavailable')

    def test_frozen_model_and_assessment_approval_flags_unchanged(self):
        config = json.loads(self.config.read_text())
        bundle = json.loads((ROOT / config['research_bundle']).read_text())
        for source in bundle['sources'].values():
            self.assertEqual(digest(ROOT / source['path']), source['sha256'])
        metadata = json.loads((ROOT / bundle['sources']['model_metadata']['path']).read_text())
        self.assertFalse(metadata['production_allowed'])
        self.assertEqual(metadata['training_rows'], 10743)

    def test_default_and_unsupported_concepts_use_explicit_general_density(self):
        for query in ['/api/dashboard', '/api/dashboard?cuisine=custom']:
            response = self.client.get(query)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json['survival_model']['cuisine_scope'], 'general_restaurant_density')
            self.assertEqual(response.json['locations'][0]['ranking_components']['cuisine'], 'All cuisines')
            self.assertNotIn('general_fit', response.json['scoring']['ranking_weights'])

    def test_location_heatmap_uses_model_scores_and_is_price_invariant(self):
        baseline = None
        for price in [18, 65]:
            response = self.client.get('/api/hex-demand?metric=location_score&cuisine=korean&level=sector'
                                       '&price_mode=exact&average_check=' + str(price))
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json['meta']['ranking_mode'], 'survival_cuisine_gap')
            self.assertTrue(response.json['features'])
            if baseline is not None:
                self.assertEqual(response.json['features'], baseline)
            baseline = response.json['features']

    def test_portable_release_matches_the_local_dashboard_connection(self):
        from survival_inference import PACKAGED_CONFIG
        local = self.response()
        with patch.dict(app.app.config, SURVIVAL_CONFIG=str(PACKAGED_CONFIG)):
            packaged = self.response()
        for key in ['locations', 'properties', 'property_locations']:
            self.assertEqual([(r['id'], r.get('opportunity', r.get('fit_score'))) for r in local[key]],
                             [(r['id'], r.get('opportunity', r.get('fit_score'))) for r in packaged[key]])
        self.assertEqual(local['survival_model']['model_version'], packaged['survival_model']['model_version'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
