"""Package the checked model and aggregate inference inputs, never training rows."""
import argparse
import json
from pathlib import Path
import shutil

from research_pipeline import ROOT, ResearchAFT, digest, resolve


def package(config, destination):
    config, destination = resolve(config), resolve(destination)
    if destination.exists():
        raise FileExistsError('Select a new release directory; existing releases are immutable')
    original = json.loads(resolve(json.loads(config.read_text())['research_bundle']).read_text())
    destination.mkdir(parents=True)
    payload = dict(original)
    payload['sources'] = {}
    payload['snapshots'] = []
    payload['data_dir'] = str((destination / 'data').relative_to(ROOT))
    copied = {}

    def copy(source, target):
        source, target = resolve(source), Path(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        if digest(source) != digest(target):
            raise ValueError(f'Package copy differs from source: {source}')
        relative = str(target.relative_to(ROOT))
        copied[relative] = {'sha256': digest(target), 'source_path': str(source.relative_to(ROOT))}
        return {'path': relative, 'sha256': digest(target)}

    for name, item in original['sources'].items():
        if digest(resolve(item['path'])) != item['sha256']:
            raise ValueError(f'Original bundle checksum mismatch: {name}')
        payload['sources'][name] = copy(item['path'], destination / Path(item['path']).name)
    data_dir = resolve(original.get('data_dir', 'data'))
    for index, name in enumerate(original['snapshots']):
        source = resolve(name)
        manifest = json.loads(source.read_text())
        target = destination / 'data' / source.relative_to(data_dir)
        payload['sources'][f'snapshot_manifest_{index}'] = copy(source, target)
        payload['snapshots'].append(str(target.relative_to(ROOT)))
        for entry in manifest['snapshots']:
            source_csv = data_dir / entry['path']
            if digest(source_csv) != entry['sha256']:
                raise ValueError(f'Snapshot checksum mismatch: {source_csv}')
            target_csv = destination / 'data' / entry['path']
            key = 'snapshot_' + source_csv.stem
            payload['sources'][key] = copy(source_csv, target_csv)
    payload['note'] = ('Portable research-prototype connection; original model, audit and aggregate '
                       'input bytes are preserved. Not verified business-survival prediction.')
    bundle = destination / 'bundle.json'
    bundle.write_text(json.dumps(payload, indent=2) + '\n')
    from datetime import date
    ResearchAFT(bundle, date.today().isoformat())
    (destination / 'dashboard_model.json').write_text(json.dumps({
        'research_bundle': str(bundle.relative_to(ROOT)),
        'cuisine_scores': payload['sources']['cuisine_scores']['path'],
    }, indent=2) + '\n')
    (destination / 'release_manifest.json').write_text(json.dumps({
        'schema': 'aggregate-research-inference-package-v1',
        'training_rows_included': False, 'private_accounts_included': False,
        'model_retrained': False, 'verified_business_survival': False,
        'files': copied,
        'bundle_sha256': digest(bundle),
        'configuration_sha256': digest(destination / 'dashboard_model.json'),
    }, indent=2) + '\n')
    return {'status': 'packaged', 'directory': str(destination), 'files': len(copied)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(package(args.config, args.destination), indent=2))
