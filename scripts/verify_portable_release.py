"""Verify the installed, real release without Git, existing accounts or local services."""
import json
import os
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'demo'), str(ROOT / 'scripts')]


def verify():
    import app as module
    from check_model_readiness import run
    from customer_access_inference import access_engine
    from portable_release import read_manifest

    manifest = read_manifest(ROOT)
    report = run(require_atharv=True)
    if report['gate'] != 'passed':
        raise ValueError(json.dumps(report, indent=2))
    assert report['runtime']['model_version'] == manifest['model_version']
    package = module.integrated_package()
    assert len(package['tracts']) == 2243
    assert package['subway_dayparts'], 'Subway time-of-day data is missing'
    access, status = access_engine()
    assert access is not None, status
    for kind, metadata in access.manifests.items():
        assert access.runs[kind].resolve().is_relative_to(ROOT)
        for name in ('master', 'listings'):
            assert Path(metadata['sources'][name]['path']).resolve().is_relative_to(ROOT)
    from datetime import date

    from customer_access_inference import parameters
    from scoring import Concept
    concept = Concept()
    table = access.table('tract_run', parameters(concept), date.today().isoformat())
    eligible = {str(row['geoid']) for row in package['tracts']}
    available = table.loc[table.inverse_walkability_percentile.notna() & table.index.isin(eligible)]
    assert not available.empty, 'No eligible tract has a customer-access assessment'
    access_row = access.assessment('tract_run', str(available.index[0]), concept)
    assert access_row['index'] is not None, access_row
    client = module.app.test_client()
    assert client.get('/').status_code == 200
    assert client.get('/readyz').status_code == 200
    assert client.get('/api/geography/nyc-boundary').status_code == 200
    recipes = client.get('/api/menu/recipes?q=chicken')
    assert recipes.status_code == 200 and recipes.json['library_total'] == 3805, recipes.json
    prices = client.post('/api/menu/price-benchmarks', json={'lines': [{'name': 'flour', 'unit': 'lb'}]})
    assert prices.status_code == 200 and prices.json['items'][0]['benchmark'] is not None, prices.json
    with closing(sqlite3.connect(f'file:{module.OSM_TILES_PATH}?mode=ro', uri=True)) as connection:
        z, x, tms_y = connection.execute('SELECT zoom_level,tile_column,tile_row FROM tiles LIMIT 1').fetchone()
    tile = client.get(f'/api/osm/tiles/{z}/{x}/{2 ** z - 1 - tms_y}.pbf')
    assert tile.status_code == 200 and tile.data
    with closing(sqlite3.connect(f'file:{module.OSM_WALK_NETWORK_PATH}?mode=ro', uri=True)) as connection:
        assert connection.execute('SELECT count(*) FROM nodes').fetchone()[0] == 1972718
    report['portable_dashboard'] = {'passed': True, 'eligible_tracts': 2243, 'recipes': 3805,
        'customer_access': 'available', 'local_map_tiles': 'available', 'walking_network': 'available',
        'subway_dayparts': 'available', 'account_database': 'new_disposable_store',
        'git_checkout_required': False, 'existing_local_services_required': False}
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='groundwork-portable-verify-') as temporary:
        os.environ['GROUNDWORK_INSTANCE_DIR'] = temporary
        verify()
