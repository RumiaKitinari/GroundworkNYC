"""Build the explicitly selected public runtime snapshot, never the whole data tree."""
import gzip
import hashlib
import json
import re
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RELEASE = '20261207T164056Z_e6ffe529'
HANDOFF = 'data/research_handoffs/atharv_20261207_21b7bb3b/survival_experiments'
PART_BYTES = 45 * 1024 * 1024
DESTINATION = ROOT / 'release_assets'


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def build():
    selected = {}
    directories = [f'data/integrated/releases/{RELEASE}', HANDOFF,
                   'data/output/customer_access_dashboard/final_20261207',
                   'data/output/feature_engineering/final_20261207',
                   'data/menu', 'data/subway', 'data/concept_images']
    for directory in directories:
        for path in (ROOT / directory).rglob('*'):
            if (path.is_file() and not path.is_symlink() and path.name != '.DS_Store'
                    and '__pycache__' not in path.parts and path.suffix != '.pyc'):
                selected[path.relative_to(ROOT).as_posix()] = path
    for name in ['data/osm/nyc_walk_network.sqlite',
                 'data/osm/NewYork-mbtiles-shortbread/NewYork.mbtiles',
                 'data/osm/NewYork-mbtiles-shortbread/README.txt',
                 'data/osm/NewYork-mbtiles-shortbread/README.html',
                 'data/osm/NewYork-mbtiles-shortbread/CHECKSUM.txt',
                 'data/listings/synthetic_properties.csv',
                 'data/listings/synthetic_properties.manifest.json',
                 'data/listings/public_opportunities.csv',
                 'data/output/otis_model/dashboard_model.json',
                 'data/output/atharv_final_20261207/baseline_bundle.json',
                 'data/output/customer_access_dashboard/dashboard_access.json']:
        selected[name] = ROOT / name
    secret = re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|'
                        rb'gh[pousr]_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16}|GOCSPX-[A-Za-z0-9_-]{20,}')
    for name, path in selected.items():
        if any(part.startswith('.env') or part in {'instance', 'accounts.sqlite3', '.local-backups'} for part in Path(name).parts):
            raise ValueError(f'Private path: {name}')
        if name in {'data/osm/nyc_walk_network.sqlite', 'data/osm/NewYork-mbtiles-shortbread/NewYork.mbtiles'}:
            continue  # Only the two explicitly selected, schema-reviewed OSM databases.
        if path.suffix in {'.pem', '.key', '.sqlite', '.sqlite3', '.db', '.pkl', '.joblib'}:
            raise ValueError(f'Unexpected private artifact: {name}')
        raw = path.read_bytes()
        if secret.search(raw):
            raise ValueError(f'Possible credential in {name}; values not printed')
    DESTINATION.mkdir(exist_ok=True)
    if list(DESTINATION.glob('groundwork-finalized-v1.tar.gz.*')):
        raise ValueError('Release assets already exist; use a new version instead of replacing a published snapshot')
    files = {}
    with tempfile.TemporaryDirectory(prefix='.portable-build-', dir=ROOT / 'data') as temporary:
        archive_path = Path(temporary) / 'runtime.tar.gz'
        with archive_path.open('wb') as output, gzip.GzipFile(fileobj=output, mode='wb', mtime=0, compresslevel=6) as zipped:
            with tarfile.open(fileobj=zipped, mode='w|', format=tarfile.USTAR_FORMAT) as archive:
                for name, path in sorted(selected.items()):
                    size = path.stat().st_size
                    checksum = sha256(path)
                    files[name] = {'bytes': size, 'sha256': checksum}
                    info = tarfile.TarInfo(name)
                    info.size = size
                    info.mode = 0o644
                    with path.open('rb') as stream:
                        archive.addfile(info, stream)
        parts = []
        with archive_path.open('rb') as stream:
            while chunk := stream.read(PART_BYTES):
                name = f'groundwork-finalized-v1.tar.gz.{len(parts) + 1:03d}'
                (DESTINATION / name).write_bytes(chunk)
                parts.append({'file': name, 'bytes': len(chunk), 'sha256': hashlib.sha256(chunk).hexdigest()})
        manifest = {'schema': 'groundwork-portable-runtime-v1', 'version': 'finalized-2026-12-07-v1',
                    'data_release': RELEASE, 'model_version': 'atharv-baseline-aft-8abca1110044',
                    'ranking_weights': {'survival': .6, 'cuisine_gap': .4},
                    'archive_bytes': archive_path.stat().st_size,
                    'installed_bytes': sum(item['bytes'] for item in files.values()),
                    'accounts_and_credentials_included': False,
                    'source': 'Explicit project-owner authorization to publish the complete runnable capstone snapshot',
                    'parts': parts, 'files': files}
        (DESTINATION / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps({key: manifest[key] for key in ('version', 'archive_bytes', 'installed_bytes', 'model_version')}))
    print(f'{len(files)} files in {len(parts)} checked parts')


if __name__ == '__main__':
    build()
