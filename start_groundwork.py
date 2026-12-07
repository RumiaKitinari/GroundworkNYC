"""Run the complete finalized dashboard from a Git clone or downloaded source ZIP."""
import argparse
import hashlib
import os
import subprocess
import sys
import venv
from pathlib import Path

from scripts.portable_release import ROOT, install


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=5001)
    parser.add_argument('--setup-only', action='store_true', help='Install data and dependencies without starting Flask')
    parser.add_argument('--check', action='store_true', help='Verify the native model and installed dashboard features, then exit')
    parser.add_argument('--no-install', action='store_true', help='Use the current Python environment instead of creating .venv')
    args = parser.parse_args()
    if sys.version_info[:2] not in {(3, 12), (3, 14)}:
        parser.error('Use a verified Python version: 3.12 (recommended) or 3.14.')
    if not 1 <= args.port <= 65535:
        parser.error('Port must be in 1-65535')
    manifest = install()
    python = Path(sys.executable)
    if not args.no_install:
        directory = ROOT / '.venv'
        python = directory / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
        if not python.is_file():
            print('Creating the local Python environment...', flush=True)
            venv.EnvBuilder(with_pip=True).create(directory)
        requirement_files = [ROOT / 'requirements.txt', ROOT / 'codes/requirements-access.txt',
                             *sorted((ROOT / 'demo').glob('requirements*.txt'))]
        checksum = hashlib.sha256(b''.join(path.read_bytes() for path in requirement_files)).hexdigest()
        marker = directory / '.groundwork-runtime.sha256'
        if not marker.is_file() or marker.read_text().strip() != checksum:
            subprocess.run([str(python), '-m', 'pip', 'install', '-r', 'requirements.txt'], cwd=ROOT, check=True)
            marker.write_text(checksum + '\n')
    environment = dict(os.environ)
    environment.setdefault('GROUNDWORK_DATA_DIR', str(ROOT / 'data/integrated/releases' / manifest['data_release']))
    environment.setdefault('GROUNDWORK_SURVIVAL_CONFIG', str(ROOT / 'data/output/otis_model/dashboard_model.json'))
    if args.check:
        subprocess.run([str(python), 'scripts/verify_portable_release.py'], cwd=ROOT, env=environment, check=True)
    elif not args.setup_only:
        print(f'Open http://127.0.0.1:{args.port} and continue as a guest. Press Ctrl+C to stop.', flush=True)
        subprocess.run([str(python), '-m', 'flask', '--app', 'demo/app.py', 'run',
                        '--host', '127.0.0.1', '--port', str(args.port), '--no-reload'],
                       cwd=ROOT, env=environment, check=True)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('\nGroundwork stopped.')
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error)) from error
