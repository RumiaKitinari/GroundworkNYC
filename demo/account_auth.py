"""Firebase authentication and SQLite workspace sessions."""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import sqlite3
import ssl
import time
from contextlib import closing
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

import certifi
from flask import (
    abort,
    current_app,
    g,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from werkzeug.security import check_password_hash

SESSION_SECONDS = 7 * 24 * 60 * 60
PASSWORD_MIN_LENGTH = 8
RESEND_SECONDS = 60
SCHEMA_VERSION = 3
EMAIL_PATTERN = re.compile(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}", re.ASCII)
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}", re.ASCII)


def secret_key(path, production):
    configured = os.getenv("GROUNDWORK_SECRET_KEY")
    if production and (not configured or len(configured) < 32 or configured.startswith("replace_with_")):
        raise RuntimeError("Production requires a generated GROUNDWORK_SECRET_KEY of at least 32 characters.")
    if configured:
        return configured
    if not path.exists():
        with NamedTemporaryFile(mode="w", dir=path.parent) as temporary:
            temporary.write(secrets.token_hex(32))
            temporary.flush()
            try:
                os.link(temporary.name, path)
            except FileExistsError:
                pass
    return path.read_text().strip()


def open_accounts(path):
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    try:
        path.chmod(0o600)
        connection.execute("PRAGMA foreign_keys=ON")
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise sqlite3.DatabaseError("Account schema requires a newer version of Groundwork.")
        if version < SCHEMA_VERSION:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                if connection.execute("PRAGMA user_version").fetchone()[0] < 1:
                    migrate_accounts(connection)
                if connection.execute("PRAGMA user_version").fetchone()[0] < 2:
                    connection.execute("ALTER TABLE accounts ADD COLUMN workspace_owner TEXT")
                    connection.execute("UPDATE accounts SET workspace_owner=email")
                    connection.execute("ALTER TABLE accounts ADD COLUMN pending_email TEXT")
                    connection.execute("PRAGMA user_version=2")
                if connection.execute("PRAGMA user_version").fetchone()[0] < 3:
                    connection.execute("ALTER TABLE accounts ADD COLUMN firebase_uid TEXT")
                    connection.execute("CREATE UNIQUE INDEX accounts_uid ON accounts(firebase_uid)")
                    connection.execute("ALTER TABLE account_sessions ADD COLUMN refresh_token TEXT")
                    connection.execute("DELETE FROM account_tokens")
                    connection.execute("PRAGMA user_version=3")
        return connection
    except BaseException:
        connection.close()
        raise


def migrate_accounts(db):
    db.execute("CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL)")
    db.execute("""CREATE TABLE IF NOT EXISTS account_workspaces (
        account_id INTEGER PRIMARY KEY REFERENCES accounts(id), payload TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1
    )""")
    for definition in (
        "display_name TEXT NOT NULL DEFAULT ''",
        "company TEXT NOT NULL DEFAULT ''",
        "verified_at INTEGER",
        "google_subject TEXT",
    ):
        db.execute(f"ALTER TABLE accounts ADD COLUMN {definition}")
    db.execute("CREATE UNIQUE INDEX accounts_google_subject ON accounts(google_subject)")
    db.execute("""CREATE TABLE account_tokens (
        digest TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
        purpose TEXT NOT NULL, expires_at INTEGER NOT NULL, UNIQUE(account_id, purpose)
    )""")
    db.execute("""CREATE TABLE account_sessions (
        digest TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
        expires_at INTEGER NOT NULL, guest_transfer INTEGER NOT NULL DEFAULT 0
    )""")
    db.execute("CREATE INDEX account_sessions_account ON account_sessions(account_id)")
    db.execute("""CREATE TABLE auth_limits (
        scope TEXT NOT NULL, bucket TEXT NOT NULL, window INTEGER NOT NULL,
        attempts INTEGER NOT NULL, PRIMARY KEY(scope, bucket, window)
    )""")
    db.execute("""CREATE TABLE google_nonces (
        digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL
    )""")
    db.execute("PRAGMA user_version=1")


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def normalize_email(value):
    email = value.strip().lower()
    local, _, domain = email.partition("@")
    if (len(email) <= 254 and len(local) <= 64 and EMAIL_PATTERN.fullmatch(email)
            and not local.startswith(".") and not local.endswith(".")
            and all(label and len(label) <= 63 and not label.startswith("-") and not label.endswith("-")
                    for label in domain.split(".")) and ".." not in local):
        return email
    return ""


def safe_equal(saved, supplied):
    return bool(saved and supplied) and secrets.compare_digest(saved.encode(), supplied.encode())


def valid_new_password(password):
    # HTML minlength/maxlength and the Firebase web SDK count UTF-16 code units.
    return PASSWORD_MIN_LENGTH <= len(password.encode("utf-16-le")) // 2 <= 38


def mail_origin():
    origin = os.getenv("GROUNDWORK_PUBLIC_ORIGIN", "" if os.getenv("APP_ENV") == "production" else "http://localhost:5001").rstrip("/")
    try:
        parsed = urlsplit(origin)
        valid = (parsed.hostname and not parsed.username and not parsed.password
                 and not parsed.path and not parsed.query and not parsed.fragment
                 and (parsed.scheme == "https" or (
                     os.getenv("APP_ENV") != "production" and parsed.scheme == "http"
                     and parsed.hostname in {"localhost", "127.0.0.1", "::1"})))
        valid = valid and (parsed.port is None or parsed.port > 0)
    except ValueError:
        return ""
    return origin if valid else ""


FIREBASE_KEY = "AIzaSyAhH-owGEKDgxKNZZile48Yk5579JijUJY"


class FirebaseError(Exception):
    def __init__(self, code, status=400):
        self.code = code
        self.status = status


FIREBASE_TLS = ssl.create_default_context(cafile=certifi.where())


def firebase(method, **payload):
    refresh = method == "token"
    url = ("https://securetoken.googleapis.com/v1/token" if refresh else
           f"https://identitytoolkit.googleapis.com/v1/accounts:{method}")
    data = urlencode(payload) if refresh else json.dumps(payload)
    content_type = "application/x-www-form-urlencoded" if refresh else "application/json"
    req = Request(f"{url}?key={FIREBASE_KEY}", data.encode(), {"Content-Type": content_type})
    try:
        with urlopen(req, timeout=12, context=FIREBASE_TLS) as response:
            return json.load(response)
    except HTTPError as exc:
        try:
            code = json.load(exc)["error"]["message"].split(" :")[0]
        except (KeyError, ValueError, TypeError):
            code = "SERVICE_ERROR"
        raise FirebaseError(code, 503 if exc.code >= 500 else 400) from None
    except (URLError, OSError, ValueError):
        raise FirebaseError("SERVICE_ERROR", 503) from None


def providers(user):
    return {entry.get("providerId") for entry in user.get("providerUserInfo", [])}


def identity(token):
    users = firebase("lookup", idToken=token).get("users", [])
    if (len(users) != 1 or users[0].get("disabled")
            or not providers(users[0]).intersection({"password", "google.com"})):
        raise FirebaseError("USER_DISABLED")
    return users[0]


def google_identity(token, *, linking=False, fresh=False):
    if not token or len(token) > 8192:
        raise FirebaseError("INVALID_GOOGLE_CREDENTIAL", 403)
    # Firebase authenticates this exact token over TLS before its claims are used.
    user = identity(token)
    try:
        _, payload, _ = token.split(".")
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        sign_in_provider = claims["firebase"]["sign_in_provider"]
        valid = (claims["aud"] == "groundworknyc"
                 and claims["iss"] == "https://securetoken.google.com/groundworknyc"
                 and claims["sub"] == user["localId"]
                 and user.get("emailVerified") is True and user.get("email")
                 and "google.com" in providers(user)
                 and (sign_in_provider == "google.com" or (linking and sign_in_provider == "password")))
        auth_time = claims["auth_time"]
        if not valid or type(auth_time) is not int or auth_time > int(time.time()) + 60:
            raise ValueError
    except (KeyError, TypeError, ValueError):
        raise FirebaseError("INVALID_GOOGLE_CREDENTIAL", 403) from None
    if fresh and time.time() - auth_time > 300:
        raise FirebaseError("GOOGLE_REAUTH_REQUIRED", 403)
    return user


def sign_in(email, password):
    return firebase("signInWithPassword", email=email, password=password, returnSecureToken=True)


def send_email(kind, **fields):
    firebase("sendOobCode", requestType=kind, continueUrl=mail_origin() + "/", **fields)


class AccountAuth:
    def __init__(self, account_db, csrf_token):
        self.account_db = account_db
        self.csrf_token = csrf_token

    def load_session(self):
        g.account = None
        if session.get("access") != "account":
            return
        raw = session.get("account_session", "")
        with closing(self.account_db()) as db:
            row = db.execute("""SELECT accounts.*, s.guest_transfer, s.refresh_token
                FROM account_sessions s JOIN accounts ON accounts.id=s.account_id
                WHERE digest=? AND expires_at>? AND firebase_uid IS NOT NULL""",
                (digest(raw), int(time.time()))).fetchone()
        if row:
            try:
                tokens = firebase("token", grant_type="refresh_token", refresh_token=row["refresh_token"])
                user = identity(tokens["id_token"])
                if (user.get("emailVerified") is True and user["localId"] == row["firebase_uid"]
                        and session.get("auth_provider", "password") in providers(user)):
                    with closing(self.account_db()) as db, db:
                        if db.execute("UPDATE account_sessions SET refresh_token=? WHERE digest=?",
                                      (tokens["refresh_token"], digest(raw))).rowcount:
                            g.account = dict(row, email=user["email"], providers=providers(user))
                            return
            except FirebaseError as exc:
                if exc.status == 503:
                    abort(503, "Account service temporarily unavailable.")
            with closing(self.account_db()) as db, db:
                db.execute("DELETE FROM account_sessions WHERE digest=?", (digest(raw),))
        with closing(self.account_db()) as db:
            legacy = db.execute("""SELECT 1 FROM account_sessions s JOIN accounts a ON a.id=s.account_id
                WHERE digest=? AND expires_at>? AND firebase_uid IS NULL AND refresh_token IS NULL""",
                (digest(raw), int(time.time()))).fetchone()
        session.clear()
        if legacy:
            session["legacy_session"] = raw

    def render(self, mode="login", *, error=None, notice=None, email="", resend_after=0, token="", status=200):
        account = g.get("account")
        token_view = bool(token)
        profile, onboarding = {}, False
        if account:
            profile = {"display_name": account["display_name"], "company": account["company"]}
            with closing(self.account_db()) as db:
                workspace = db.execute("SELECT payload FROM account_workspaces WHERE account_id=?", (account["id"],)).fetchone()
            onboarding = not workspace or not json.loads(workspace["payload"]).get("active_brief")
        preview = request.args.get("advisor") if request.endpoint == "index" else None
        verify_token = token if mode == "verify" else ""
        response = current_app.make_response((render_template(
            "index.html", access=session.get("access"), email=account["email"] if account else None,
            csrf=self.csrf_token(), auth_error=error, auth_notice=notice, auth_mode=mode, auth_email=email, resend_after=resend_after,
            workspace_owner=account["workspace_owner"] if account else None,
            reset_token=token if mode == "reset" else "", verification_token=verify_token,
            verify_token=verify_token, verify_requires_password=False,
            advisor_preview=preview if preview in {"sample", "live"} else None,
            account_profile=profile, account_has_password=bool(account and "password" in account["providers"]),
            google_linked=bool(account and "google.com" in account["providers"]),
            firebase_uid=account["firebase_uid"] if account else None,
            onboarding_required=onboarding, password_min_length=PASSWORD_MIN_LENGTH,
            guest_transfer_available=bool(account and account["guest_transfer"]),
        ), status))
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer" if token_view else "strict-origin-when-cross-origin"
        return response

    @staticmethod
    def take_limit(db, scope, key, window, maximum):
        count = db.execute(
            """INSERT INTO auth_limits VALUES (?, ?, ?, 1)
               ON CONFLICT DO UPDATE SET attempts=MIN(attempts+1, ?) RETURNING attempts""",
            (scope, digest(key), window, maximum + 1),
        ).fetchone()[0]
        return count <= maximum

    def allowed(self, action, email=""):
        window = int(time.time()) // 900
        by_email = action in {"login", "signup", "resend", "forgot"}
        scopes = [(f"{action}:ip", request.remote_addr or "", 60 if action == "login" else 30)]
        if by_email and email:
            scopes.append((f"{action}:email", email, 8 if action == "login" else 3))
        if action == "verify":
            token = request.form.get("token", "")
            if TOKEN_PATTERN.fullmatch(token):
                scopes.append(("verify:token", token, 8))
        if action in {"password", "email", "delete"} and g.get("account"):
            scopes.append((f"{action}:account", str(g.account["id"]), 8))
        with closing(self.account_db()) as db, db:
            db.execute("DELETE FROM auth_limits WHERE window < ?", (window - 1,))
            results = [self.take_limit(db, scope, key, window, maximum) for scope, key, maximum in scopes]
        return all(results)

    def create_session(self, db, account, refresh_token, guest_transfer=False):
        now = int(time.time())
        raw = secrets.token_urlsafe(32)
        db.execute("DELETE FROM account_sessions WHERE expires_at<=?", (now,))
        db.execute("INSERT INTO account_sessions VALUES (?, ?, ?, ?, ?)",
                   (digest(raw), account["id"], now + SESSION_SECONDS, int(guest_transfer), refresh_token))
        return raw

    def set_session(self, account, raw, provider="password"):
        session.clear()
        session.update(access="account", account_id=account["id"], email=account["email"], account_session=raw, auth_provider=provider)
        session.permanent = True
        return redirect(url_for("index"))

    def rotate_to(self, access, advisor=None):
        if g.get("account"):
            with closing(self.account_db()) as db, db:
                db.execute("DELETE FROM account_sessions WHERE digest=?", (digest(session["account_session"]),))
        session.clear()
        if access:
            session["access"] = access
        preview = advisor if access == "guest" and advisor in {"sample", "live"} else None
        return redirect(url_for("index", advisor=preview))

    @staticmethod
    def password_error(form):
        password = form.get("password", "")
        if not valid_new_password(password):
            return f"Password must be {PASSWORD_MIN_LENGTH}–38 characters."
        if password != form.get("confirmation", ""):
            return "Passwords do not match."
        return None

    def signup(self, form, email):
        name = form.get("display_name", "").strip()
        error = self.password_error(form)
        if not email or not 1 <= len(name) <= 100:
            error = "Enter your name and a valid email address."
        if error:
            return self.render("signup", error=error, email=email, status=400)
        tokens = firebase("signUp", email=email, password=form["password"], displayName=name, returnSecureToken=True)
        try:
            send_email("VERIFY_EMAIL", idToken=tokens["idToken"])
        except FirebaseError as exc:
            return self.render("verify", email=email, status=exc.status,
                               error="Your account was created, but the verification email request failed. Try resending it.")
        return self.render("verify", email=email, resend_after=RESEND_SECONDS,
                           notice="Check your inbox for the verification link, then sign in.")

    def login(self, form, email):
        password = form.get("password", "")
        try:
            tokens = sign_in(email, password)
        except FirebaseError as exc:
            if exc.code not in {"INVALID_LOGIN_CREDENTIALS", "EMAIL_NOT_FOUND", "INVALID_PASSWORD"}:
                raise
            with closing(self.account_db()) as db:
                legacy = db.execute("SELECT * FROM accounts WHERE email=? AND firebase_uid IS NULL", (email,)).fetchone()
            if not legacy or not legacy["password_hash"] or not check_password_hash(legacy["password_hash"], password):
                raise
            if not valid_new_password(password):
                return self.render("signup", email=email,
                                   notice="Create your upgraded account with an 8–38 character password. Your previous Groundwork password will reconnect your workspace.")
            try:
                upgraded = firebase("signUp", email=email, password=password, returnSecureToken=True)
            except FirebaseError as registration_error:
                if registration_error.code == "EMAIL_EXISTS":
                    return self.render("login", email=email, error="Use your Firebase account password to sign in, or reset it.", status=400)
                raise
            send_email("VERIFY_EMAIL", idToken=upgraded["idToken"])
            return self.render("verify", email=email, notice="Verify your email to finish upgrading your Groundwork account.")
        user = identity(tokens["idToken"])
        if user.get("emailVerified") is not True:
            return self.render("verify", error="Verify your email before signing in.", email=email, status=403)
        return self.start_workspace_session(user, tokens["refreshToken"], form)

    def google(self, form):
        account = g.get("account")
        linking = form.get("intent") == "link"
        if linking != bool(account):
            return self.render("settings" if account else "login",
                               error="Sign in to the workspace you want to link first.", status=403)
        user = google_identity(form.get("id_token", ""), linking=linking)
        refresh = form.get("refresh_token", "")
        if not refresh or len(refresh) > 8192:
            raise FirebaseError("INVALID_GOOGLE_CREDENTIAL", 403)
        updated = firebase("token", grant_type="refresh_token", refresh_token=refresh)
        refreshed = google_identity(updated["id_token"], linking=linking)
        if (refreshed["localId"] != user["localId"]
                or (linking and account["firebase_uid"] != user["localId"])):
            raise FirebaseError("GOOGLE_ACCOUNT_MISMATCH", 403)
        if linking:
            with closing(self.account_db()) as db, db:
                if not db.execute("""UPDATE account_sessions SET refresh_token=?
                    WHERE digest=? AND account_id=? AND expires_at>?""",
                    (updated["refresh_token"], digest(session["account_session"]), account["id"], int(time.time()))).rowcount:
                    raise FirebaseError("GOOGLE_REAUTH_REQUIRED", 403)
            account.update(email=refreshed["email"], providers=providers(refreshed))
            return self.render("settings", notice="Your Google account is linked.")
        subject = next((item.get("rawId") for item in refreshed["providerUserInfo"]
                        if item.get("providerId") == "google.com"), None)
        return self.start_workspace_session(refreshed, updated["refresh_token"], form, provider="google.com", google_subject=subject)

    def start_workspace_session(self, user, refresh, form, *, provider="password", google_subject=None):
        uid = user["localId"]
        email = user["email"]
        with closing(self.account_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            account = db.execute("SELECT * FROM accounts WHERE firebase_uid=?", (uid,)).fetchone()
            if not account:
                legacy = db.execute("SELECT * FROM accounts WHERE email=? AND firebase_uid IS NULL",
                                    (normalize_email(user["email"]),)).fetchone()
                prior_session = db.execute("""SELECT account_id FROM account_sessions WHERE digest=?
                    AND expires_at>? AND refresh_token IS NULL""",
                    (digest(session.get("legacy_session", "")), int(time.time()))).fetchone()
                google_legacy = db.execute("""SELECT * FROM accounts WHERE google_subject=?
                    AND firebase_uid IS NULL""", (google_subject,)).fetchone() if google_subject else None
                if google_legacy:
                    legacy = google_legacy
                has_session_proof = bool(legacy and prior_session and prior_session["account_id"] == legacy["id"])
                if legacy and (google_legacy or legacy["password_hash"] or has_session_proof):
                    proof = form.get("legacy_password") or form.get("password", "")
                    if not google_legacy and not has_session_proof and not check_password_hash(legacy["password_hash"], proof):
                        return self.render("login", error="Enter your previous Groundwork password to restore your workspace.",
                                           email=email, status=403)
                    db.execute("DELETE FROM account_sessions WHERE account_id=?", (legacy["id"],))
                    account = db.execute("UPDATE accounts SET firebase_uid=?, password_hash='', email=? WHERE id=? RETURNING *",
                                         (uid, "firebase:" + uid, legacy["id"])).fetchone()
                else:
                    account = db.execute("""INSERT INTO accounts(firebase_uid,email,password_hash,workspace_owner,display_name)
                        VALUES(?,?, '',?,?) RETURNING *""", (uid, "firebase:" + uid, uid, user.get("displayName", ""))).fetchone()
            raw = self.create_session(db, account, refresh, session.get("access") == "guest")
        return self.set_session(dict(account, email=user["email"]), raw, provider)

    def link_page(self, action, raw):
        if action not in {"reset", "verify"} or not raw:
            return self.render(error="Open the latest link in your inbox.", status=400)
        return self.render(action, token=raw)

    @staticmethod
    def session_is_current(db, account_id):
        raw = session.get("account_session", "")
        return raw and db.execute(
            "SELECT guest_transfer FROM account_sessions WHERE digest=? AND account_id=? AND expires_at>?",
            (digest(raw), account_id, int(time.time())),
        ).fetchone()

    @staticmethod
    def consume_transfer(db, account_id):
        return db.execute(
            """UPDATE account_sessions SET guest_transfer=0
               WHERE digest=? AND account_id=? AND expires_at>? AND guest_transfer=1""",
            (digest(session["account_session"]), account_id, int(time.time())),
        ).rowcount

    def settings(self, form):
        account = g.get("account")
        if not account:
            return self.render(error="Log in to update account settings.", status=401)
        name, company = (form.get(field, "").strip() for field in ("display_name", "company"))
        if not 1 <= len(name) <= 100 or len(company) > 100:
            return self.render("settings", error="Enter a name and keep each field under 101 characters.", status=400)
        with closing(self.account_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if not self.session_is_current(db, account["id"]):
                return self.render("settings", error="Log in again to continue.", status=401)
            db.execute("UPDATE accounts SET display_name=?, company=? WHERE id=?", (name, company, account["id"]))
        g.account.update(display_name=name, company=company)
        return self.render("settings", notice="Account settings saved.")


    def sensitive_settings(self, form, action):
        account = g.get("account")
        if not account:
            return self.render(error="Sign in to manage your account.", status=401)
        if action == "delete" and form.get("confirmation") != "DELETE":
            return self.render("settings", error="Type DELETE to confirm.", status=400)
        if action == "delete" and form.get("id_token"):
            token = form["id_token"]
            user = google_identity(token, fresh=True)
            if user["localId"] != account["firebase_uid"]:
                raise FirebaseError("GOOGLE_ACCOUNT_MISMATCH", 403)
        else:
            if "password" not in account["providers"]:
                return self.render("settings", error="Use your Google account to manage sign-in and confirm deletion.", status=403)
            tokens = sign_in(account["email"], form.get("current_password", ""))
            if tokens["localId"] != account["firebase_uid"]:
                return self.render("settings", error="Sign in again.", status=403)
            token = tokens["idToken"]
        if action == "email":
            email = normalize_email(form.get("email", ""))
            if not email or email == account["email"]:
                return self.render("settings", error="Enter a different, valid email address.", status=400)
            send_email("VERIFY_AND_CHANGE_EMAIL", idToken=token, newEmail=email)
            return self.render("settings", notice="Open the verification link in your new inbox to change your email.")
        if action == "password":
            error = self.password_error(form)
            if error:
                return self.render("settings", error=error, status=400)
            updated = firebase("update", idToken=token, password=form["password"], returnSecureToken=True)
            with closing(self.account_db()) as db, db:
                db.execute("DELETE FROM account_sessions WHERE account_id=?", (account["id"],))
                raw = self.create_session(db, account, updated["refreshToken"], account["guest_transfer"])
            self.set_session(account, raw)
            return self.render("settings", notice="Your password has been changed.")
        with closing(self.account_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if not self.session_is_current(db, account["id"]):
                return self.render("settings", error="Sign in again to delete this account.", status=401)
            firebase("delete", idToken=token)
            for table in ("account_sessions", "account_tokens", "account_workspaces"):
                db.execute(f"DELETE FROM {table} WHERE account_id=?", (account["id"],))
            db.execute("DELETE FROM accounts WHERE id=?", (account["id"],))
        session.clear()
        g.account = None
        return self.render(notice="Your account has been deleted.")

    def action(self, action):
        if action not in {"google", "login", "signup", "guest", "logout", "resend", "forgot", "verify", "reset", "settings", "password", "email", "delete"}:
            return "Not found", 404
        if request.content_length and request.content_length > 32_768:
            return "Request too large.", 413
        form = request.form
        if not safe_equal(session.get("csrf_token", ""), form.get("csrf_token", "")):
            return "Invalid CSRF token. Reload the page and try again.", 400
        if action in {"logout", "guest"}:
            return self.rotate_to("guest" if action == "guest" else None, form.get("advisor"))
        if g.get("account") and action in {"login", "signup"}:
            return redirect(url_for("index"))
        email = normalize_email(form.get("email", ""))
        permitted = self.allowed(action, email)
        mode = {"password": "settings", "email": "settings", "delete": "settings", "resend": "verify"}.get(action, action)
        if action == "google":
            mode = "settings" if g.get("account") else "login"
        if not permitted:
            return self.render(mode, error="Too many attempts. Please try again later.", status=429)
        try:
            if action == "google":
                return self.google(form)
            if action == "signup":
                return self.signup(form, email)
            if action == "login":
                return self.login(form, email)
            if action in {"password", "email", "delete"}:
                return self.sensitive_settings(form, action)
            if action == "settings":
                return self.settings(form)
            if action == "forgot":
                try:
                    send_email("PASSWORD_RESET", email=email)
                except FirebaseError as exc:
                    if exc.code != "EMAIL_NOT_FOUND":
                        raise
                return self.render("forgot", notice="If an account exists, check your inbox for the password reset link.")
            if action == "resend":
                tokens = sign_in(email, form.get("password", ""))
                send_email("VERIFY_EMAIL", idToken=tokens["idToken"])
                return self.render("verify", email=email, resend_after=RESEND_SECONDS, notice="Check your inbox for a new verification link.")
            code = form.get("token", "")
            if action == "reset":
                error = self.password_error(form)
                if error:
                    return self.render(mode, token=code, error=error, status=400)
                firebase("resetPassword", oobCode=code, newPassword=form["password"])
                return self.render(notice="Your password has been reset. Sign in with your new password.")
            firebase("update", oobCode=code)
            return self.render(notice="Email confirmed. Sign in to continue.")
        except FirebaseError as exc:
            messages = {
                "GOOGLE_ACCOUNT_MISMATCH": "Choose the Google account linked to this workspace.",
                "INVALID_GOOGLE_CREDENTIAL": "Google sign-in could not be confirmed. Choose a verified Google account and try again.",
                "GOOGLE_REAUTH_REQUIRED": "Sign in with Google again to confirm this change.",
                "INVALID_ID_TOKEN": "Your sign-in expired. Please sign in again.",
                "EMAIL_EXISTS": "This email is already registered. Sign in or request a password reset.",
                "INVALID_LOGIN_CREDENTIALS": "Email or password is incorrect.",
                "INVALID_PASSWORD": "Email or password is incorrect.",
                "EMAIL_NOT_FOUND": "Email or password is incorrect.",
                "INVALID_EMAIL": "Enter a valid email address.",
                "EXPIRED_OOB_CODE": "This link has expired. Request a fresh email.",
                "INVALID_OOB_CODE": "This link is invalid or has been used. Request a fresh email.",
                "TOO_MANY_ATTEMPTS_TRY_LATER": "Too many attempts. Please try again later.",
                "OPERATION_NOT_ALLOWED": "This account operation is unavailable.",
                "WEAK_PASSWORD": "Choose a stronger password between 8 and 38 characters.",
                "PASSWORD_DOES_NOT_MEET_REQUIREMENTS": "Choose a stronger password between 8 and 38 characters.",
            }
            return self.render(mode, email=email, token=form.get("token", ""),
                               error=messages.get(exc.code, "Account service unavailable. Please try again."),
                               status=exc.status)
