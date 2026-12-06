"""Run the browser account journey on loopback with disposable storage and an in-process Firebase REST double."""
from firebase_test_fixture import FirebaseFixture
import logging
import os
import secrets
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from unittest.mock import patch

from werkzeug.serving import make_server


def main():
    with tempfile.TemporaryDirectory(prefix="groundwork-account-") as directory:
        os.environ.update(GROUNDWORK_INSTANCE_DIR=directory, APP_ENV="test")
        import account_auth
        import app

        assert app.ACCOUNTS_PATH.parent.resolve() == Path(directory).resolve()
        server = make_server("127.0.0.1", 0, app.app, threaded=True)
        origin = f"http://127.0.0.1:{server.server_port}"
        os.environ["GROUNDWORK_PUBLIC_ORIGIN"] = origin
        mailbox = Path(directory) / "mail.jsonl"
        mailbox.touch()
        logging.getLogger("werkzeug").setLevel(logging.ERROR)
        provider = FirebaseFixture(mailbox)
        script = Path(__file__).with_suffix(".cjs")
        environment = os.environ.copy()
        if "--google" in sys.argv:
            # The disposable test process alone serves this SDK double.
            from flask import abort, request

            guard = secrets.token_urlsafe()
            environment["GOOGLE_FIXTURE_SECRET"] = guard
            script = Path(__file__).with_name("check_google_browser.cjs")

            @app.app.post("/_test/google-sdk")
            def google_sdk():
                if not secrets.compare_digest(request.headers.get("X-Fixture-Secret", ""), guard):
                    abort(403)
                data = request.get_json()
                email = data["email"]
                user = provider.users.get(email)
                if data["op"] == "prepare":
                    if not user or user.get("password") != data["password"]:
                        abort(403)
                    return {"verified": user["emailVerified"], "uid": user["localId"]}
                if data["op"] == "link":
                    if not user or user.get("password") != data["password"] or user["localId"] != data["uid"]:
                        abort(403)
                    user = provider.google_user(email, uid=data["uid"])
                elif not user:
                    user = provider.google_user(email)
                return provider.issue(user, "google.com")

        with patch.object(account_auth, "urlopen", provider):
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                subprocess.run(["node", script, origin, mailbox, *sys.argv[1:]], check=True, env=environment)
            finally:
                server.shutdown()
                worker.join()
                server.server_close()


if __name__ == "__main__":
    main()
