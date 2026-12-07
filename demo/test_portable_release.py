"""Installation must work without owner files and fail before replacing local work."""
import hashlib
import io
import json
import sys
import tarfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from portable_release import destination, install


def snapshot(root, extra=None):
    name = 'data/integrated/releases/test/master.csv'
    payload = b'geoid,value\n36081000100,1\n'
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode='w:gz') as archive:
        for key, raw in [(name, payload), *([extra] if extra else [])]:
            member = tarfile.TarInfo(key)
            member.size = len(raw)
            archive.addfile(member, io.BytesIO(raw))
    raw = output.getvalue()
    assets = root / 'release_assets'
    assets.mkdir()
    part = 'groundwork-finalized-v1.tar.gz.001'
    (assets / part).write_bytes(raw)
    value = {'schema': 'groundwork-portable-runtime-v1', 'accounts_and_credentials_included': False,
             'ranking_weights': {'survival': .6, 'cuisine_gap': .4}, 'data_release': 'test',
             'model_version': 'fabricated', 'archive_bytes': len(raw), 'installed_bytes': len(payload),
             'parts': [{'file': part, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}],
             'files': {name: {'bytes': len(payload), 'sha256': hashlib.sha256(payload).hexdigest()}}}
    (assets / 'manifest.json').write_text(json.dumps(value))
    return root / name, assets / part, payload


def test_fresh_install_is_repeatable_and_preserves_unrelated_files(tmp_path):
    target, _, payload = snapshot(tmp_path)
    account = tmp_path / 'instance/accounts.sqlite3'
    account.parent.mkdir()
    account.write_bytes(b'existing personal account store')
    install(tmp_path)
    assert target.read_bytes() == payload
    install(tmp_path)
    assert target.read_bytes() == payload
    assert account.read_bytes() == b'existing personal account store'
    assert not list((tmp_path / 'data').glob('.portable-stage-*'))


def test_corrupt_part_installs_nothing(tmp_path):
    target, part, _ = snapshot(tmp_path)
    part.write_bytes(part.read_bytes() + b'changed')
    with pytest.raises(ValueError, match='damaged release part'):
        install(tmp_path)
    assert not target.exists()


def test_existing_local_improvement_is_never_replaced(tmp_path):
    target, _, _ = snapshot(tmp_path)
    target.parent.mkdir(parents=True)
    target.write_bytes(b'local improvement')
    with pytest.raises(ValueError, match='preserved'):
        install(tmp_path)
    assert target.read_bytes() == b'local improvement'


def test_unlisted_archive_member_installs_nothing(tmp_path):
    target, _, _ = snapshot(tmp_path, ('data/unlisted.csv', b'not approved'))
    with pytest.raises(ValueError, match='Unexpected archive entry'):
        install(tmp_path)
    assert not target.exists()


@pytest.mark.parametrize('name', ['../outside', '/data/absolute', 'data/../../outside',
    'data/instance/accounts.sqlite3', 'data/.env.production', 'data\\outside', 'data//alias', 'data/./alias'])
def test_archive_paths_cannot_escape_or_write_private_state(tmp_path, name):
    with pytest.raises(ValueError):
        destination(tmp_path, name)


def test_existing_symlink_cannot_redirect_installation(tmp_path):
    outside = tmp_path / 'outside'
    outside.mkdir()
    root = tmp_path / 'checkout'
    root.mkdir()
    (root / 'data').symlink_to(outside, target_is_directory=True)
    with pytest.raises(ValueError, match='leaves this checkout'):
        destination(root, 'data/master.csv')
