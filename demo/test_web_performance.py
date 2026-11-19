"""Transport optimizations preserve evidence, inventory and cache boundaries."""
import copy
import gzip
import re

from app import app
from web_performance import dashboard_summary


def test_summary_keeps_inventory_order_population_and_saved_evidence():
    def area(id):
        return {'id': id, 'opportunity': 70, 'name': id,
                'assessment_policy': {'cuisine_mode': 'pooled_cuisine_supply', 'recommendation_eligible': True},
                'market_profile': {'population': 0, 'jobs': None}, 'score_components': [{'score': 70}]}
    payload = {'selected': 'a', 'locations': [area('a'), area('b')], 'saved_locations': [area('saved')],
               'property_locations': [area('a'), area('other')],
               'properties': [{'id': 'p', 'location_id': 'a', 'lead_type': 'synthetic', 'asking_rent': None,
                               'customer_access': {'index': 0, 'status': 'available', 'basis': 'Detailed'},
                               'survival': {'probability': .7}}],
               'comparison': {'count': 100, 'mean': 51.25, 'median': 50, 'complete_population': True}}
    original = copy.deepcopy(payload)
    result = dashboard_summary(payload, {})
    assert payload == original
    assert result['comparison'] == original['comparison']
    assert [row['id'] for row in result['locations']] == ['a', 'b']
    assert [row['id'] for row in result['property_locations']] == ['other']
    assert result['locations'][0]['score_components'] == payload['locations'][0]['score_components']
    assert result['locations'][1]['_details_loaded'] is False
    assert result['saved_locations'][0]['_details_loaded'] is True
    assert result['locations'][1]['market_profile'] == {'population': 0, 'jobs': None}
    assert result['properties'][0]['asking_rent'] is None
    assert result['properties'][0]['customer_access']['index'] == 0
    selected = dashboard_summary(payload, {'detail_id': 'b'})
    assert selected['locations'][1]['_details_loaded'] is True
    assert selected['locations'][0]['_details_loaded'] is False


def test_compression_negotiation_and_private_html_round_trip():
    client = app.test_client()
    raw = client.get('/')
    encoded = client.get('/', headers={'Accept-Encoding': 'gzip'})
    assert encoded.headers['Content-Encoding'] == 'gzip'
    # CSRF is stable within this session, so compression is lossless.
    assert gzip.decompress(encoded.data) == raw.data
    assert 'no-store' in encoded.headers['Cache-Control']
    assert 'Accept-Encoding' in encoded.headers['Vary']
    assert 'Content-Encoding' not in client.get('/', headers={'Accept-Encoding': 'gzip;q=0'}).headers


def test_static_fingerprints_cache_only_matching_content_and_support_revalidation():
    client = app.test_client()
    page = client.get('/').text
    url = re.search(r'src="([^\"]*/runtime.js\?v=[a-f0-9]+)"', page).group(1)
    asset = client.get(url)
    assert 'immutable' in asset.headers['Cache-Control']
    assert client.get(url, headers={'If-None-Match': asset.headers['ETag']}).status_code == 304
    assert 'immutable' not in client.get('/static/js/runtime.js?v=old').headers['Cache-Control']
    assert 'immutable' not in client.get('/static/js/runtime.js').headers['Cache-Control']
    assert 'Content-Encoding' not in client.get(url, headers={'Range': 'bytes=0-99', 'Accept-Encoding': 'gzip'}).headers
    assert 'src="/static/vendor/chartjs/chart.umd.js' not in page
    assert 'window.GROUNDWORK_CHART_URL' in page


def test_detail_identifier_rejected_before_loading_any_data():
    assert app.test_client().get('/api/dashboard/details/invalid').status_code == 400
