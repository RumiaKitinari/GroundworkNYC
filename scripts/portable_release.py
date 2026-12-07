"""Install the bundled capstone snapshot using only the Python standard library."""
import hashlib
import json
import os
import re
import shutil
import tarfile
import tempfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = Path('release_assets/manifest.json')


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def destination(root, name):
    if not isinstance(name, str):
        raise ValueError('Snapshot paths must be strings')
    path = PurePosixPath(name)
    if ('\\' in name or path.as_posix() != name or path.is_absolute()
            or '..' in path.parts or not path.parts or path.parts[0] != 'data'
            or any(part.startswith('.env') or part in {'instance', '.local-backups', 'accounts.sqlite3'}
                   for part in path.parts)):
        raise ValueError(f'Unsupported snapshot path: {name}')
    target = root.joinpath(*path.parts)
    if not target.resolve().is_relative_to(root.resolve()):
        raise ValueError(f'Snapshot path leaves this checkout: {name}')
    return target


def read_manifest(root=ROOT):
    value = json.loads((root / MANIFEST).read_text())
    if (value.get('schema') != 'groundwork-portable-runtime-v1'
            or value.get('accounts_and_credentials_included') is not False
            or value.get('ranking_weights') != {'survival': .6, 'cuisine_gap': .4}
            or not isinstance(value.get('files'), dict) or not value['files']
            or not isinstance(value.get('parts'), list) or not value['parts']):
        raise ValueError('Unsupported portable release manifest')
    for name, item in value['files'].items():
        destination(root, name)
        if (type(item.get('bytes')) is not int or item['bytes'] < 0
                or not re.fullmatch('[a-f0-9]{64}', item.get('sha256', ''))):
            raise ValueError(f'Invalid snapshot identity: {name}')
    for index, item in enumerate(value['parts'], 1):
        if (item.get('file') != f'groundwork-finalized-v1.tar.gz.{index:03d}'
                or type(item.get('bytes')) is not int or item['bytes'] <= 0
                or not re.fullmatch('[a-f0-9]{64}', item.get('sha256', ''))):
            raise ValueError('Invalid portable release part')
    if (sum(item['bytes'] for item in value['parts']) != value.get('archive_bytes')
            or sum(item['bytes'] for item in value['files'].values()) != value.get('installed_bytes')):
        raise ValueError('Portable release sizes disagree')
    return value


def matches(path, item):
    return path.is_file() and path.stat().st_size == item['bytes'] and digest(path) == item['sha256']


def install(root=ROOT):
    root = root.resolve()
    manifest = read_manifest(root)
    missing = []
    for name, item in manifest['files'].items():
        path = destination(root, name)
        if path.exists() and not matches(path, item):
            raise ValueError(f'Existing local file differs from this release: {name}. '
                             'It has been preserved. Install a fresh branch download in another directory.')
        if not path.exists():
            missing.append(name)
    if missing:
        print(f'Installing {len(missing)} snapshot files; checking all archive parts...', flush=True)
        for item in manifest['parts']:
            if not matches(root / MANIFEST.parent / item['file'], item):
                raise ValueError(f'Missing or damaged release part: {item["file"]}. Download the complete branch again.')
        (root / 'data').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='.portable-stage-', dir=root / 'data') as temporary:
            staging = Path(temporary)
            archive_path = staging / 'runtime.tar.gz'
            with archive_path.open('wb') as output:
                for item in manifest['parts']:
                    with (root / MANIFEST.parent / item['file']).open('rb') as stream:
                        shutil.copyfileobj(stream, output, length=1024 * 1024)
            seen = set()
            with tarfile.open(archive_path, mode='r|gz') as archive:
                for member in archive:
                    name = member.name
                    if name in seen or name not in manifest['files'] or not member.isfile():
                        raise ValueError(f'Unexpected archive entry: {name}')
                    seen.add(name)
                    item = manifest['files'][name]
                    if member.size != item['bytes']:
                        raise ValueError(f'Archive entry size mismatch: {name}')
                    path = destination(staging, name)
                    path.parent.mkdir(parents=True, exist_ok=True)
                    with archive.extractfile(member) as stream, path.open('wb') as output:
                        shutil.copyfileobj(stream, output, length=1024 * 1024)
                    if digest(path) != item['sha256']:
                        raise ValueError(f'Archive entry checksum mismatch: {name}')
            if seen != manifest['files'].keys():
                raise ValueError('The release archive is incomplete')
            # Verify the entire payload before installing any of its files.
            for name in missing:
                target = destination(root, name)
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    if not matches(target, manifest['files'][name]):
                        raise ValueError(f'Local file changed during installation: {name}')
                else:
                    os.replace(destination(staging, name), target)
    current = root / 'data/integrated/current'
    if not current.exists() and not current.is_symlink():
        try:
            current.symlink_to(Path('releases') / manifest['data_release'], target_is_directory=True)
        except OSError:
            pass  # The launcher sets an explicit data path on systems without symlink permission.
    print(f'Ready: {manifest["model_version"]}, fixed 60/40 ranking, {len(manifest["files"])} verified files.', flush=True)
    return manifest


if __name__ == '__main__':
    install()
