"""Native author-adapter contracts using isolated, fabricated source/model data."""
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import xgboost as xgb
from scipy.special import ndtr

from atharv_model import AtharvAFT, digest, state
from survival_inference import model_state


@pytest.fixture
def bundle(tmp_path):
    names = ['population_density', 'is_chain', 'open_year']
    values = np.array([[float(index), 0., 2023.] for index in range(12)])
    matrix = xgb.DMatrix(values, feature_names=names)
    matrix.set_float_info('label_lower_bound', np.arange(1, 13, dtype=float))
    matrix.set_float_info('label_upper_bound', np.arange(1, 13, dtype=float) + .2)
    model = xgb.train({'objective': 'survival:aft', 'aft_loss_distribution': 'normal',
                       'aft_loss_distribution_scale': 1., 'nthread': 1, 'seed': 440}, matrix, 3)
    native = tmp_path / 'model.json';model.save_model(native)
    metadata = tmp_path / 'meta.json'
    metadata.write_text(json.dumps({'features': names, 'n_rounds': 3, 'horizon_years': 3.,
                                   'aft_scale': 1., 'latest_snapshot': '2026-10-04', 'reference_open_year': 2023}))
    required = ['geoid', 'borough', 'nta_code', 'land_area_sq_miles', 'population_density_per_sq_mile',
                'median_household_income_2024', 'neighbor_income_2024_estimate', 'total_jobs', 'population_2024',
                'subway_weekly_ridership', 'nearest_subway_distance_miles', 'citibike_departures_per_sq_mile_latest_month',
                'taxi_zone', 'dropoffs_latest_month', 'pickups_latest_month', 'registered_storefronts',
                'leased_storefronts', 'food_nightlife_poi_count', 'bar_nightlife_competitor_count',
                'cafe_competitor_count', 'neighbor_geoids', 'centroid_latitude', 'centroid_longitude']
    master = tmp_path / 'master.csv'
    rows = [{**dict.fromkeys(required, 1), 'geoid': '36081000100', 'borough': 'Queens',
             'nta_code': 'Q1', 'neighbor_geoids': '', 'centroid_latitude': 40.74, 'centroid_longitude': -73.9,
             'population_density_per_sq_mile': 1000}]
    pd.DataFrame(rows).to_csv(master, index=False)
    life = tmp_path / 'life.csv'
    pd.DataFrame([{'camis': 'fabricated', 'lat': 40.74, 'lon': -73.9, 'open_date': '2021-01-01',
                   'close_date': '2025-01-01 00:00:00', 'last_snapshot': '2026-10-04'}]).to_csv(life, index=False)
    builder = Path(__file__).with_name('atharv_features.py')
    files = {'model': native, 'model_metadata': metadata, 'master': master,
             'lifespans': life, 'feature_builder': builder}
    path = tmp_path / 'bundle.json'
    path.write_text(json.dumps({'schema': 'atharv-archive-prototype-v1', 'candidate': 'test-only',
           'verified_business_survival': False, 'production_allowed': False,
           'ranking_weights': {'survival': .6, 'cuisine_gap': .4},
           'sources': {name: {'path': str(value), 'sha256': digest(value)} for name, value in files.items()}}))
    return path


def test_native_prediction_matches_original_aft_formula_and_keeps_reference_assumptions(bundle):
    engine = AtharvAFT(bundle)
    result = engine.predict([{'geoid': '36081000100'}])['36081000100']
    times = engine.booster.predict(xgb.DMatrix(engine.frame[engine.columns].to_numpy(float), feature_names=engine.columns))
    expected = 1 - ndtr(np.log(3.) - np.log(times[0]))
    assert abs(result['probability'] - expected) < 1e-7
    assert not result['verified_business_survival']
    assert result['assumptions'] == {'is_chain': 0, 'open_year': 2023}
    assert result['archive_snapshot'] == '2026-10-04'
    assert result['context_observed_through'] is None
    assert result['provenance'][0]['point_in_time_training_features_verified'] is False


def test_timestamp_formatted_closure_is_not_resurrected_as_an_active_competitor(bundle):
    engine = AtharvAFT(bundle)
    assert engine.frame.competitors_400m_at_open.iloc[0] == 0
    assert engine.competition.count(40.74, -73.9, '2024-01-01') == 1


def test_unknown_tract_or_missing_features_does_not_manufacture_native_output(bundle):
    engine = AtharvAFT(bundle)
    assert engine.predict([]) == {}
    assert engine.predict([{'geoid': '36081009999'}]) == {}
    engine.frame.loc[:, 'population_density'] = np.nan
    assert engine.predict([{'geoid': '36081000100'}]) == {}


@pytest.mark.parametrize('field,value', [('production_allowed', True), ('verified_business_survival', True),
                                       ('ranking_weights', {'survival': .5, 'cuisine_gap': .5})])
def test_bundle_cannot_change_weights_or_claim_scientific_approval(bundle,field,value):
    data = json.loads(bundle.read_text());data[field] = value;bundle.write_text(json.dumps(data))
    with pytest.raises(ValueError):AtharvAFT(bundle)


def test_tampered_source_fails_closed_and_cannot_change_active_model(bundle,tmp_path):
    data = json.loads(bundle.read_text())
    Path(data['sources']['master']['path']).write_text('tampered')
    config = tmp_path / 'config.json';config.write_text(json.dumps({'atharv_bundle': str(bundle)}))
    engine, status = model_state(config)
    assert engine is None and status['status'] == 'invalid_artifact'
    assert 'checksum' in status['message']


def test_unknown_listings_cannot_be_silently_matched_to_a_nearby_tract(bundle):
    engine = AtharvAFT(bundle)
    listings = pd.DataFrame([{'property_id': 'missing', 'geoid': 36081009999, 'borough': 'Queens',
                              'latitude': 40.74, 'longitude': -73.9}])
    with pytest.raises(ValueError,match='pinned author context'):engine.predict_listings(listings)


def test_bundle_state_invalidates_when_a_checked_source_changes(bundle):
    _, status = state(bundle)
    assert status['source_type'] == 'atharv_archive_proxy_aft'
    data = json.loads(bundle.read_text())
    path = Path(data['sources']['master']['path'])
    path.write_text(path.read_text() + '\n')
    with pytest.raises(ValueError,match='checksum'):state(bundle)
