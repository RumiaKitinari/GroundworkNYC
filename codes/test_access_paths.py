"""A copied access bundle must use its own files when the original still exists."""
from pathlib import Path

import access_paths


def test_local_snapshot_takes_precedence_over_original_machine_path(tmp_path, monkeypatch):
    original = tmp_path / 'original/data/master.csv'
    original.parent.mkdir(parents=True)
    original.write_text('original')
    local_data = tmp_path / 'download/data'
    local_data.mkdir(parents=True)
    local = local_data / 'master.csv'
    local.write_text('downloaded')
    monkeypatch.setattr(access_paths, 'DATA_ROOT', local_data)
    assert access_paths.bundle_path(str(original)) == local
    assert access_paths.bundle_path('data/master.csv') == local
    local.unlink()
    assert access_paths.bundle_path(str(original)) == original


def test_missing_owner_path_relocates_into_download(tmp_path, monkeypatch):
    monkeypatch.setattr(access_paths, 'DATA_ROOT', tmp_path / 'data')
    assert access_paths.bundle_path('/nonexistent-owner/data/master.csv') == tmp_path / 'data/master.csv'
    assert access_paths.bundle_path('/elsewhere/context.csv') == Path('/elsewhere/context.csv')
    assert access_paths.bundle_path(r'C:\Users\owner\project\data\master.csv') == tmp_path / 'data/master.csv'
