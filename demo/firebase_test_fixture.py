"""In-process Firebase REST double used exclusively by the regression tests."""
import base64
import time
import io
import json
import secrets
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit


class FirebaseFixture:
    def __init__(self, mailbox=None):
        self.users = {}
        self.actions = {}
        self.tokens = {}
        self.providers = {}
        self.mailbox = mailbox

    def fail(self, code):
        body = io.BytesIO(json.dumps({"error": {"message": code}}).encode())
        raise HTTPError("https://identitytoolkit.googleapis.com", 400, code, {}, body)

    def google_user(self, email, uid=None):
        user = self.users.get(email)
        if user is None:
            user = dict(localId=uid or secrets.token_hex(12), email=email, emailVerified=True,
                        displayName="Fixture Owner", providerUserInfo=[])
            self.users[email] = user
        if uid and uid != user["localId"]:
            raise ValueError("Google fixture UID mismatch")
        if not any(p["providerId"] == "google.com" for p in user["providerUserInfo"]):
            user["providerUserInfo"].append({"providerId": "google.com", "rawId": "google-" + user["localId"]})
        return user

    def issue(self, user, provider="password", auth_time=None):
        def segment(value):
            return base64.urlsafe_b64encode(json.dumps(value).encode()).rstrip(b"=").decode()

        now = int(time.time())
        auth_time = now if auth_time is None else auth_time
        claims = {"iss": "https://securetoken.google.com/groundworknyc", "aud": "groundworknyc",
                  "sub": user["localId"], "user_id": user["localId"], "email_verified": user["emailVerified"],
                  "iat": now, "exp": now + 3600, "auth_time": auth_time, "firebase": {"sign_in_provider": provider}}
        token = ".".join([segment({"alg": "RS256"}), segment(claims), secrets.token_urlsafe()])
        refresh = secrets.token_urlsafe()
        self.tokens[token] = self.tokens[refresh] = user
        self.providers[refresh] = (provider, auth_time)
        return {"idToken": token, "refreshToken": refresh, "expiresIn": "3600",
                "localId": user["localId"], "email": user["email"]}

    def __call__(self, request, **kwargs):
        path = urlsplit(request.full_url).path
        if path == "/v1/token":
            data = parse_qs(request.data.decode())
            user = self.tokens.get(data["refresh_token"][0])
            if not user:
                self.fail("INVALID_REFRESH_TOKEN")
            issued = self.issue(user, *self.providers[data["refresh_token"][0]])
            result = {"id_token": issued["idToken"], "refresh_token": issued["refreshToken"],
                      "user_id": user["localId"], "expires_in": "3600"}
        else:
            assert path.startswith("/v1/accounts:"), path
            result = self.accounts(path.split(":")[-1], json.loads(request.data))
        return io.BytesIO(json.dumps(result).encode())

    def accounts(self, action, data):
        email = data.get("email")
        user = self.users.get(email)
        if "idToken" in data:
            user = self.tokens.get(data["idToken"])
            if not user:
                self.fail("INVALID_ID_TOKEN")
        if action == "signUp":
            if user:
                self.fail("EMAIL_EXISTS")
            self.users[email] = user = dict(localId=secrets.token_hex(12), email=email,
                                            password=data["password"], emailVerified=False, displayName=data.get("displayName", ""),
                                            providerUserInfo=[{"providerId": "password"}])
            return self.issue(user)
        if action == "signInWithPassword":
            if not user or user.get("password") != data["password"]:
                self.fail("INVALID_LOGIN_CREDENTIALS")
            return self.issue(user)
        if action == "lookup":
            return {"users": [{k: v for k, v in user.items() if k != "password"}]}
        if action == "sendOobCode":
            if not user:
                self.fail("EMAIL_NOT_FOUND")
            code = secrets.token_urlsafe()
            purpose = data["requestType"]
            recipient = data.get("newEmail", user["email"])
            self.actions[code] = (user, purpose, recipient)
            if self.mailbox:
                with self.mailbox.open("a") as messages:
                    print(json.dumps(dict(email=recipient, purpose=purpose, code=code)), file=messages)
            return {"email": recipient}
        if action == "resetPassword" or "oobCode" in data:
            entry = self.actions.get(data["oobCode"])
            if not entry:
                self.fail("INVALID_OOB_CODE")
            user, purpose, recipient = entry
            if action == "update" or "newPassword" in data:
                del self.actions[data["oobCode"]]
                if purpose in ("PASSWORD_RESET", "VERIFY_AND_CHANGE_EMAIL"):
                    self.tokens = {k: v for k, v in self.tokens.items() if v is not user}
                if purpose == "VERIFY_EMAIL":
                    user["emailVerified"] = True
                elif purpose == "VERIFY_AND_CHANGE_EMAIL":
                    del self.users[user["email"]]
                    user["email"] = recipient
                    self.users[recipient] = user
                elif purpose == "PASSWORD_RESET":
                    user["password"] = data["newPassword"]
            return {"email": user["email"], "requestType": purpose, "localId": user["localId"]}
        if action == "update":
            for field in ("displayName", "password"):
                if field in data:
                    user[field] = data[field]
            return self.issue(user)
        if action == "delete":
            del self.users[user["email"]]
            self.tokens = {k: v for k, v in self.tokens.items() if v is not user}
            return {}
        raise AssertionError(action)
