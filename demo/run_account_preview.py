"""Run an isolated loopback dashboard using Firebase Authentication."""
import argparse
import logging
import os
from pathlib import Path
import tempfile


def preview_directory(path):
    path = path.expanduser().absolute() if path else Path(tempfile.mkdtemp(prefix="groundwork-preview-"))
    marker = path / ".groundwork-preview"
    path.mkdir(parents=True, mode=0o700, exist_ok=True)
    if path.is_symlink() or path.stat().st_uid != os.getuid() or path.stat().st_mode & 0o077:
        raise ValueError("Choose a private, owner-only directory for the preview.")
    if not any(path.iterdir()):
        with marker.open("x") as output:
            output.write("Groundwork local preview v1\n")
    if (marker.is_symlink() or not marker.is_file() or marker.read_text() != "Groundwork local preview v1\n"
            or any(item.is_symlink() for item in path.iterdir())):
        raise ValueError("Use a new directory or a previously initialized Groundwork preview.")
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5001)
    parser.add_argument("--directory", type=Path)
    args = parser.parse_args()
    if os.getenv("APP_ENV", "").lower() == "production":
        parser.error("The isolated account preview requires a development environment.")
    if not 1 <= args.port <= 65535:
        parser.error("Choose a port between 1 and 65535.")
    try:
        directory = preview_directory(args.directory)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    origin = f"http://localhost:{args.port}"
    os.environ.update(GROUNDWORK_INSTANCE_DIR=str(directory), GROUNDWORK_PUBLIC_ORIGIN=origin,
                      GROUNDWORK_TRUST_PROXY="0")

    from app import app
    from flask import request

    @app.before_request
    def loopback_host():
        if request.host not in {f"localhost:{args.port}", f"127.0.0.1:{args.port}"}:
            return "Use the local preview address.", 400

    print(f"Website {origin}", flush=True)
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
    app.run(host="127.0.0.1", port=args.port, debug=False, use_reloader=False, load_dotenv=False)


if __name__ == "__main__":
    main()
