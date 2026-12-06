"""Flask authentication and account workspace regression tests."""

import json
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from firebase_test_fixture import FirebaseFixture
from urllib.parse import urlsplit

import account_auth
import app as module
from flask import template_rendered
from werkzeug.security import generate_password_hash


def workspace_for(name):
    brief = {"conceptName": name, "profile": "coffee"}
    return {
        "active_brief": brief,
        "briefs": [brief],
        "shortlists": {"groundwork-shortlist:test": ["36061000100"]},
        "menus": {"groundwork-menu-v2:test": [{"id": "tea", "name": "Tea", "section": "Drinks"}]},
    }


class AuthClientMixin:
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.accounts_path = Path(directory) / "accounts.sqlite3"
        self.enterContext(patch.object(module, "ACCOUNTS_PATH", self.accounts_path))
        self.enterContext(patch.dict(module.app.config, TESTING=True, SECRET_KEY="auth-test-secret"))
        self.enterContext(patch.dict(os.environ, {
            "GROUNDWORK_PUBLIC_ORIGIN": "http://localhost:5001",
        }))
        self.provider = FirebaseFixture()
        self.enterContext(patch.object(account_auth, "urlopen", self.provider))
        self.client = self.new_client()

    def new_client(self):
        client = module.app.test_client()
        self.assertEqual(client.get("/").status_code, 200)
        return client

    def token(self, client=None):
        client = self.client if client is None else client
        with client.session_transaction() as session:
            return session["csrf_token"]

    def auth(self, client, action, **fields):
        return client.post(f"/auth/{action}", data={"csrf_token": self.token(client), **fields})

    def signup(self, client, email):
        password = "correct-password"
        response = self.auth(
            client, "signup", email=email, password=password, confirmation=password, display_name="Cafe Owner",
        )
        self.assertEqual(response.status_code, 200)
        self.verify_email(client, email, password)
        self.assertEqual(self.auth(client, "login", email=email, password=password).status_code, 302)
        self.assertEqual(client.get("/").status_code, 200)

    def mail_link(self, email, endpoint):
        purpose = {"verify": "VERIFY_EMAIL", "reset": "PASSWORD_RESET"}[endpoint]
        code = next(code for code, (_, kind, recipient) in reversed(self.provider.actions.items())
                    if kind == purpose and recipient == email)
        return f"/auth/{endpoint}?token={code}"

    def verify_email(self, client, email, password):
        link = self.mail_link(email, "verify")
        self.assertEqual(client.get(link).status_code, 200)
        token = urlsplit(link).query.removeprefix("token=")
        self.assertEqual(self.auth(client, "verify", token=token, password=password).status_code, 200)

    def write_workspace(self, client, workspace, revision, *, token=None):
        return client.put(
            "/api/workspace",
            json={"workspace": workspace, "revision": revision},
            headers={"X-CSRF-Token": self.token(client) if token is None else token},
        )


class AuthTests(AuthClientMixin, unittest.TestCase):
    def entry_context(self, client):
        contexts = []

        def record(sender, template, context, **extra):
            contexts.append(context)

        with template_rendered.connected_to(record, module.app):
            self.assertEqual(client.get("/").status_code, 200)
        context, = contexts
        return context

    def google_login(self, client, issued, **extra):
        return self.auth(client, "google", id_token=issued["idToken"],
                         refresh_token=issued["refreshToken"], **extra)

    def test_google_workspace_is_bound_to_provider_uid_and_restores(self):
        email = "owner@example.test"
        self.signup(self.client, email)
        saved = workspace_for("Private concept")
        self.assertEqual(self.write_workspace(self.client, saved, 0).status_code, 200)
        self.auth(self.client, "logout")

        # Even a verified Google identity with the same email cannot claim this UID.
        self.provider.users.pop(email)
        other = self.provider.google_user(email)
        issued = self.provider.issue(other, "google.com")
        browser = self.new_client()
        self.assertLess(self.google_login(browser, issued).status_code, 400)
        self.assertEqual(browser.get("/").status_code, 200)
        self.assertIsNone(browser.get("/api/workspace").json["workspace"])
        separate = workspace_for("Google concept")
        self.assertEqual(self.write_workspace(browser, separate, 0).status_code, 200)
        self.auth(browser, "logout")
        returning = self.new_client()
        self.assertLess(self.google_login(returning, self.provider.issue(other, "google.com")).status_code, 400)
        self.assertEqual(returning.get("/api/workspace").json["workspace"], separate)

    def test_link_requires_current_workspace_and_preserves_saved_data(self):
        email = "linked@example.test"
        self.signup(self.client, email)
        original = workspace_for("Original workspace")
        self.write_workspace(self.client, original, 0)
        unrelated = self.provider.google_user("other@example.test")
        self.assertGreaterEqual(self.google_login(self.client, self.provider.issue(unrelated, "google.com"),
                                                 intent="link").status_code, 400)
        linked = self.provider.google_user(email)
        self.assertEqual(self.google_login(self.client, self.provider.issue(linked, "password"),
                                           intent="link").status_code, 200)
        returning = self.new_client()
        self.assertLess(self.google_login(returning, self.provider.issue(linked, "google.com")).status_code, 400)
        self.assertEqual(returning.get("/api/workspace").json, {"workspace": original, "revision": 1})
        with closing(sqlite3.connect(self.accounts_path)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM accounts").fetchone()[0], 1)

    def test_google_rejects_invalid_mixed_and_unverified_credentials(self):
        first = self.provider.google_user("first@example.test")
        second = self.provider.google_user("second@example.test")
        one = self.provider.issue(first, "google.com")
        two = self.provider.issue(second, "google.com")
        for fields in (dict(id_token=one["idToken"], refresh_token=two["refreshToken"]),
                       dict(id_token="invalid", refresh_token=one["refreshToken"])):
            self.assertGreaterEqual(self.auth(self.client, "google", **fields).status_code, 400)
            self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        first["emailVerified"] = False
        self.assertGreaterEqual(self.google_login(self.client, self.provider.issue(first, "google.com")).status_code, 400)
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)

    def test_google_delete_requires_recent_google_auth_for_same_identity(self):
        user = self.provider.google_user("g@example.test")
        self.assertLess(self.google_login(self.client, self.provider.issue(user, "google.com")).status_code, 400)
        self.client.get("/")
        other = self.provider.google_user("someone@example.test")
        for tokens in (self.provider.issue(user, "google.com", auth_time=1), self.provider.issue(other, "google.com")):
            response = self.auth(self.client, "delete", confirmation="DELETE", id_token=tokens["idToken"])
            self.assertGreaterEqual(response.status_code, 400)
        self.assertEqual(self.client.get("/api/workspace").status_code, 200)

    def test_completed_brief_clears_onboarding_for_new_login_session(self):
        email = "new-owner@example.com"
        self.signup(self.client, email)
        self.assertTrue(self.entry_context(self.client)["onboarding_required"])
        self.assertEqual(self.write_workspace(self.client, workspace_for("Neighborhood Cafe"), 0).status_code, 200)
        self.assertFalse(self.entry_context(self.client)["onboarding_required"])

        returning = self.new_client()
        login = self.auth(returning, "login", email=email, password="correct-password")
        self.assertEqual(login.status_code, 302)
        self.assertFalse(self.entry_context(returning)["onboarding_required"])

    def test_email_verification_is_required_and_link_is_single_use(self):
        email = "verify@example.com"
        password = "correct-password"
        registered = self.auth(
            self.client, "signup", email=email, password=password, confirmation=password, display_name="Cafe Owner",
        )
        self.assertEqual(registered.status_code, 200)
        self.assertEqual(len(self.provider.actions), 1)
        self.assertEqual(self.auth(self.client, "login", email=email, password=password).status_code, 403)
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)

        link = self.mail_link(email, "verify")
        self.assertEqual(self.client.get(link).status_code, 200)
        self.assertEqual(self.auth(self.client, "login", email=email, password=password).status_code, 403)
        token = urlsplit(link).query.removeprefix("token=")
        self.assertEqual(self.auth(self.client, "verify", token=token, password=password).status_code, 200)
        self.assertEqual(self.auth(self.client, "verify", token=token).status_code, 400)
        self.assertEqual(self.auth(self.client, "login", email=email, password=password).status_code, 302)

    def test_unknown_account_schema_is_rejected_without_migrating(self):
        with closing(sqlite3.connect(self.accounts_path)) as db, db:
            db.execute("PRAGMA user_version=99")
        with self.assertRaisesRegex(sqlite3.DatabaseError, "newer version"):
            module.account_db()
        with closing(sqlite3.connect(self.accounts_path)) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 99)
            self.assertIsNone(db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchone())

    def test_password_reset_revokes_existing_sessions_and_consumes_link(self):
        email = "reset@example.com"
        self.signup(self.client, email)
        requester = self.new_client()
        self.assertEqual(self.auth(requester, "forgot", email=email).status_code, 200)
        link = self.mail_link(email, "reset")
        self.assertEqual(requester.get(link).status_code, 200)
        new_password = "new-correct-password"
        fields = {"token": urlsplit(link).query.removeprefix("token="),
                  "password": new_password, "confirmation": new_password}
        self.assertEqual(self.auth(requester, "reset", **fields).status_code, 200)
        self.assertEqual(self.auth(requester, "reset", **fields).status_code, 400)
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        self.assertEqual(self.auth(requester, "login", email=email, password="correct-password").status_code, 400)
        self.assertEqual(self.auth(requester, "login", email=email, password=new_password).status_code, 302)

    def test_password_bounds_match_browser_length(self):
        for password in ("x" * 8, "x" * 38, "🍎" * 19):
            self.assertTrue(account_auth.valid_new_password(password))
        for password in ("x" * 7, "x" * 39, "🍎" * 20):
            self.assertFalse(account_auth.valid_new_password(password))

    def test_password_bounds_on_all_app_routes(self):
        self.signup(self.client, "bounds@example.test")
        guest = self.new_client()
        for size in (7, 39):
            fields = dict(password="a" * size, confirmation="a" * size)
            self.assertEqual(self.auth(guest, "signup", display_name="Test", email="new@example.test", **fields).status_code, 400)
            self.assertEqual(self.auth(guest, "reset", token="unused", **fields).status_code, 400)
            self.assertEqual(self.auth(self.client, "password", current_password="correct-password", **fields).status_code, 400)

    def test_expired_server_session_rejects_an_unexpired_browser_cookie(self):
        self.signup(self.client, "expire@example.com")
        authenticated = self.client.get("/api/workspace")
        self.assertEqual(authenticated.status_code, 200)
        cookie_name = module.app.config["SESSION_COOKIE_NAME"]
        cookie = self.client.get_cookie(cookie_name)
        self.assertIsNotNone(cookie)
        with closing(sqlite3.connect(self.accounts_path)) as connection, connection:
            cursor = connection.execute("UPDATE account_sessions SET expires_at = 1")
            self.assertEqual(cursor.rowcount, 1)

        rejected = self.client.get("/api/workspace")
        self.assertEqual(rejected.status_code, 401)
        self.assertIsNone(self.client.get_cookie(cookie_name))

    def test_logout_revokes_only_the_current_server_session(self):
        credentials = {"email": "logout@example.com", "password": "correct-password"}
        self.signup(self.client, credentials["email"])
        parallel = self.new_client()
        self.assertEqual(self.auth(parallel, "login", **credentials).status_code, 302)
        cookie_name = module.app.config["SESSION_COOKIE_NAME"]
        saved_cookie = self.client.get_cookie(cookie_name)
        self.assertIsNotNone(saved_cookie)

        self.assertEqual(self.auth(self.client, "logout").status_code, 302)
        self.client.set_cookie(cookie_name, saved_cookie.value)
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        self.assertEqual(parallel.get("/api/workspace").status_code, 200)

    def transfer_workspace(self, client, workspace, revision, *, csrf=True):
        return client.post(
            "/api/workspace/transfer",
            json={"workspace": workspace, "revision": revision},
            headers={"X-CSRF-Token": self.token(client)} if csrf else {},
        )

    def test_transfer_requires_an_account_and_csrf(self):
        workspace = workspace_for("Guest Cafe")
        guest = self.new_client()
        self.assertEqual(self.transfer_workspace(self.client, workspace, 0).status_code, 401)
        self.assertEqual(self.auth(guest, "guest").status_code, 302)
        self.assertEqual(guest.get("/").status_code, 200)
        self.assertEqual(self.transfer_workspace(guest, workspace, 0).status_code, 401)

        credentials = {"email": "owner@example.com", "password": "correct-password"}
        self.signup(self.client, credentials["email"])
        self.assertEqual(self.transfer_workspace(self.client, workspace, 0).status_code, 403)
        self.assertEqual(self.auth(guest, "login", **credentials).status_code, 302)
        self.assertTrue(self.entry_context(guest)["guest_transfer_available"])
        self.assertEqual(self.transfer_workspace(guest, workspace, 0, csrf=False).status_code, 403)
        self.assertTrue(self.entry_context(guest)["guest_transfer_available"])
        self.assertEqual(self.client.get("/api/workspace").json, {"workspace": None, "revision": 0})

    def test_guest_transfer_merges_once_and_can_retry_after_a_revision_conflict(self):
        saved = workspace_for("Account Cafe")
        saved["profile"] = {"display_name": "Account Owner"}
        imported = workspace_for("Guest Cafe")
        imported["profile"] = {"display_name": "Guest Owner"}
        imported["shortlists"]["groundwork-shortlist:test"].append("36061000200")
        imported["menus"]["groundwork-menu-v2:test"] = [
            {"id": "tea", "name": "Guest Tea", "section": "Drinks"},
            {"id": "coffee", "name": "Coffee", "section": "Drinks"},
        ]
        credentials = {"email": "owner@example.com", "password": "correct-password"}
        self.signup(self.client, credentials["email"])
        self.assertEqual(self.write_workspace(self.client, saved, 0).status_code, 200)
        guest = self.new_client()
        self.assertEqual(self.auth(guest, "guest").status_code, 302)
        self.assertEqual(guest.get("/").status_code, 200)
        self.assertEqual(self.auth(guest, "login", **credentials).status_code, 302)
        self.assertTrue(self.entry_context(guest)["guest_transfer_available"])

        stale = self.transfer_workspace(guest, imported, 0)
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(stale.json["revision"], 1)
        self.assertEqual(self.client.get("/api/workspace").json, {"workspace": saved, "revision": 1})
        self.assertTrue(self.entry_context(guest)["guest_transfer_available"])

        merged = {
            **saved,
            "briefs": saved["briefs"] + imported["briefs"],
            "shortlists": imported["shortlists"],
            "menus": {"groundwork-menu-v2:test": [
                *saved["menus"]["groundwork-menu-v2:test"],
                imported["menus"]["groundwork-menu-v2:test"][1],
            ]},
        }
        transferred = self.transfer_workspace(guest, imported, 1)
        self.assertEqual(transferred.status_code, 200)
        self.assertEqual(transferred.json, {"workspace": merged, "revision": 2})
        self.assertFalse(self.entry_context(guest)["guest_transfer_available"])
        self.assertEqual(self.transfer_workspace(guest, imported, 2).status_code, 403)
        self.assertEqual(self.auth(guest, "logout").status_code, 302)
        returning = self.new_client()
        login = self.auth(returning, "login", **credentials)
        self.assertEqual(login.status_code, 302)
        self.assertEqual(returning.get("/api/workspace").json, {"workspace": merged, "revision": 2})

    def test_legacy_password_account_keeps_workspace_and_revision(self):
        workspace = workspace_for("Legacy Cafe")
        with closing(sqlite3.connect(self.accounts_path)) as connection, connection:
            connection.executescript("""
                CREATE TABLE accounts (
                    id INTEGER PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL
                );
                CREATE TABLE account_workspaces (
                    account_id INTEGER PRIMARY KEY,
                    payload TEXT NOT NULL,
                    revision INTEGER NOT NULL DEFAULT 1,
                    FOREIGN KEY(account_id) REFERENCES accounts(id)
                );
            """)
            connection.execute(
                "INSERT INTO accounts VALUES (?, ?, ?)",
                (42, "legacy@example.com", generate_password_hash("legacy-password")),
            )
            connection.execute(
                "INSERT INTO account_workspaces VALUES (?, ?, ?)", (42, json.dumps(workspace), 7)
            )

        credentials = {"email": "legacy@example.com", "password": "firebase-password"}
        self.auth(self.client, "signup", **credentials, display_name="Owner", confirmation=credentials["password"])
        self.verify_email(self.client, credentials["email"], credentials["password"])
        self.assertEqual(self.auth(self.client, "login", **credentials).status_code, 403)
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        credentials["legacy_password"] = "legacy-password"
        response = self.auth(self.client, "login", **credentials)
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/api/workspace").json, {"workspace": workspace, "revision": 7})
        updated = workspace_for("Updated Cafe")
        saved = self.write_workspace(self.client, updated, 7)
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json["revision"], 8)

        returning = self.new_client()
        response = self.auth(returning, "login", **credentials)
        self.assertEqual(response.status_code, 302)
        self.assertEqual(returning.get("/api/workspace").json, {"workspace": updated, "revision": 8})

        legacy_client = self.new_client()
        with legacy_client.session_transaction() as old_session:
            old_session.update(access="account", account_id=42, email=credentials["email"])
        self.assertEqual(legacy_client.get("/api/workspace").status_code, 401)

    def test_two_accounts_guest_and_anonymous_have_separate_access(self):
        first = self.client
        second = self.new_client()
        guest = self.new_client()
        anonymous = self.new_client()
        self.signup(first, "first@example.com")
        self.signup(second, "second@example.com")
        self.assertEqual(self.auth(guest, "guest").status_code, 302)
        self.assertEqual(guest.get("/").status_code, 200)

        first_workspace = workspace_for("First Cafe")
        second_workspace = workspace_for("Second Cafe")
        self.assertEqual(self.write_workspace(first, first_workspace, 0).status_code, 200)
        self.assertEqual(second.get("/api/workspace").json, {"workspace": None, "revision": 0})
        wrong_token = self.write_workspace(second, second_workspace, 0, token=self.token(first))
        self.assertEqual(wrong_token.status_code, 403)
        self.assertEqual(self.write_workspace(second, second_workspace, 0).status_code, 200)
        for client in (guest, anonymous):
            with self.subTest(client=client):
                self.assertEqual(client.get("/api/workspace").status_code, 401)
                self.assertEqual(self.write_workspace(client, first_workspace, 1).status_code, 401)

        self.assertEqual(first.get("/api/workspace").json, {"workspace": first_workspace, "revision": 1})
        self.assertEqual(second.get("/api/workspace").json, {"workspace": second_workspace, "revision": 1})
        self.assertEqual(self.auth(first, "logout").status_code, 302)
        self.assertEqual(first.get("/api/workspace").status_code, 401)
        self.assertEqual(second.get("/api/workspace").json, {"workspace": second_workspace, "revision": 1})

    def test_signup_login_logout_and_wrong_password(self):
        details = {"email": "chef@example.com", "password": "correct-password"}
        self.signup(self.client, details["email"])
        signed_in = self.client.get("/").data
        self.assertIn(b"chef@example.com", signed_in)
        self.assertIn(b"data-logout", signed_in)
        self.assertNotIn(b'data-auth-open="signup"', signed_in)
        self.assertEqual(self.auth(self.client, "logout").status_code, 302)
        self.assertEqual(self.client.get("/").status_code, 200)
        wrong = self.auth(self.client, "login", email=details["email"], password="wrong-password")
        self.assertEqual(wrong.status_code, 400)
        self.assertIn(b"Email or password is incorrect", wrong.data)
        right = self.auth(self.client, "login", **details)
        self.assertEqual(right.status_code, 302)

    def test_csrf_required_and_guest_entry(self):
        fresh = module.app.test_client()
        self.assertEqual(fresh.post("/auth/guest").status_code, 400)
        self.assertEqual(self.auth(self.client, "guest").status_code, 302)
        with self.client.session_transaction() as session:
            self.assertEqual(session["access"], "guest")
        guest_page = self.client.get("/").data
        self.assertIn(b'data-auth-open="login"', guest_page)
        self.assertIn(b'data-auth-open="signup"', guest_page)
        self.assertNotIn(b"data-logout", guest_page)

    def test_guest_entry_preserves_published_advisor_preview(self):
        page = self.client.get("/?advisor=sample")
        self.assertIn(b'name="advisor" value="sample"', page.data)
        response = self.auth(self.client, "guest", advisor="sample")
        self.assertEqual(response.location, "/?advisor=sample")
        self.assertEqual(self.auth(self.new_client(), "guest", advisor="unknown").location, "/")

    def test_account_workspace_is_private_validated_and_versioned(self):
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        details = {"email": "chef@example.com", "password": "correct-password"}
        self.signup(self.client, details["email"])
        initial = self.client.get("/api/workspace").json
        self.assertEqual(initial, {"workspace": None, "revision": 0})
        workspace = workspace_for("Korean Cafe")
        self.assertEqual(self.client.put("/api/workspace", json={"revision": 0, "workspace": workspace}).status_code, 403)
        self.assertEqual(self.write_workspace(self.client, {"menus": {}}, 0).status_code, 400)
        malformed = dict(workspace, menus={"bad": [{"id": "x", "name": "Dish", "section": ["Mains"]}]})
        self.assertEqual(self.write_workspace(self.client, malformed, 0).status_code, 400)
        saved = self.write_workspace(self.client, workspace, 0)
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json["revision"], 1)
        self.assertEqual(self.client.get("/api/workspace").json["workspace"], workspace)
        self.assertEqual(self.write_workspace(self.client, workspace, 0).status_code, 409)
        self.assertEqual(self.auth(self.client, "logout").status_code, 302)
        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/api/workspace").status_code, 401)
        self.assertEqual(self.auth(self.client, "login", **details).status_code, 302)
        self.assertEqual(self.client.get("/api/workspace").json["workspace"], workspace)


if __name__ == "__main__":
    unittest.main()
