"""Serve only fabricated regression fixtures; never load the private data package."""
import csv
import os
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'demo'))
from test_scoring import tract, restaurants


def write_csv(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    columns = list(dict.fromkeys(key for row in rows for key in row)) or ['geoid']
    with path.open('w', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='groundwork-browser-fixture-') as temporary:
        data = Path(temporary)
        rows = [tract(f'36081{index:06d}', borough='Queens', tract_label=str(index),
                      eligible_for_location_screening='true', centroid_latitude=40.72+index*.001,
                      centroid_longitude=-73.90+index*.001, total_jobs=1000+index,
                      nta_name='Fabricated Test Area') for index in range(1, 13)]
        write_csv(data/'master_tract_features.csv', rows)
        write_csv(data/'entities/current_restaurants.csv', [record for row in rows
                  for record in restaurants(row['geoid'], 'Italian', 25)])
        for filename in ['entities/current_storefronts.csv', 'entities/subway_stations_weekly_activity.csv',
                         'feature_readiness.csv', 'source_catalog.csv']:
            write_csv(data/filename, [])
        (data/'screening.json').write_text('{}')
        os.environ['GROUNDWORK_DATA_DIR'] = str(data)
        os.environ['GROUNDWORK_INSTANCE_DIR'] = str(data/'instance')
        os.environ['GROUNDWORK_SURVIVAL_CONFIG'] = str(data/'screening.json')
        import app as module
        module.app.config['ASSESSMENT_MODE'] = 'screening'
        module.app.config['CUSTOMER_ACCESS_CONFIG'] = str(data/'absent-access.json')
        module.SYNTHETIC_PROPERTIES_PATH = data/'absent-properties.csv'
        module.LISTINGS_PATH = data/'listings/absent.csv'
        module.OSM_WALK_NETWORK_PATH = data/'absent-network.sqlite'
        module.app.run(host='127.0.0.1', port=int(os.environ.get('GROUNDWORK_TEST_PORT', '5019')), use_reloader=False)
