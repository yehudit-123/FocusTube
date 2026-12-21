"""Server-side token revocation by token_version: logout, change password, setting a first
password and password reset confirm revoke every token of the user; the two password endpoints
and reset confirm return a fresh, working token. Real JWTs, an in-memory database.

Run with:
    python.exe -m pytest server/app/tests/test_token_revocation.py -v
"""

import hashlib
import logging
import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from server.app.tests.fake_mongo import FakeDB  # noqa: E402

TEST_SECRET = "unit-test-secret-not-used-anywhere-else-0123456789"
OLD_PASSWORD = "OldPass123!"
NEW_PASSWORD = "NewPass456!"
EXPIRED_MESSAGE = "פג תוקף ההתחברות או שהאסימון שגוי"


def _user(uid, email, *, verified=False, password=OLD_PASSWORD, **extra):
    from server.app.services.auth_service import hash_password
    return {
        "id": uid,
        "email": email,
        "display_name": uid,
        "password_hash": hash_password(password) if password else None,
        "created_at": datetime.now(timezone.utc),
        "email_verified": verified,
        **extra,
    }


@contextmanager
def _app(*users):
    """The real app (no lifespan, so no database connection) on a FakeDB holding these users,
    signing tokens with a test secret."""
    from fastapi.testclient import TestClient
    import server.app.routers.auth as auth_module
    import server.app.routers.password_reset as pr_module
    import server.app.routers.users as users_module
    import server.app.services.auth_service as auth_service
    from server.app.main import app

    db = FakeDB()
    db.users.docs.extend(users)
    with (
        patch.object(auth_service.settings, "SECRET_JWT", TEST_SECRET),
        patch.object(auth_service, "get_db", return_value=db),
        patch.object(auth_module, "get_db", return_value=db),
        patch.object(users_module, "get_db", return_value=db),
        patch.object(pr_module, "get_db", return_value=db),
        # Never send real email from unit tests.
        patch.object(pr_module, "send_email_best_effort", new=AsyncMock(return_value=True)),
    ):
        yield TestClient(app, raise_server_exceptions=False), db


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _login(client, email, password=OLD_PASSWORD):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _stored_version(db, uid):
    return next(u for u in db.users.docs if u["id"] == uid).get("token_version", 0)


class _Base(unittest.TestCase):
    def assertWorks(self, client, token):
        r = client.get("/api/users/me", headers=_auth(token))
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def assertRevoked(self, client, token):
        r = client.get("/api/users/me", headers=_auth(token))
        self.assertEqual(r.status_code, 401, r.text)
        # The same answer as an expired token.
        self.assertEqual(r.json(), {"detail": {"message": EXPIRED_MESSAGE}})


class TestLogout(_Base):
    def test_logout_revokes_this_and_every_other_device(self):
        with _app(_user("u1", "a@example.com")) as (client, db):
            device1, device2 = _login(client, "a@example.com"), _login(client, "a@example.com")
            self.assertWorks(client, device1)
            self.assertWorks(client, device2)

            r = client.post("/api/auth/logout", headers=_auth(device1))
            self.assertEqual(r.status_code, 204)
            self.assertEqual(_stored_version(db, "u1"), 1)
            self.assertRevoked(client, device1)
            self.assertRevoked(client, device2)

            # Logging in again works at the new version.
            self.assertWorks(client, _login(client, "a@example.com"))

    def test_other_users_are_not_affected(self):
        with _app(_user("u1", "a@example.com"), _user("u2", "b@example.com")) as (client, db):
            token_a, token_b = _login(client, "a@example.com"), _login(client, "b@example.com")
            client.post("/api/auth/logout", headers=_auth(token_a))
            self.assertRevoked(client, token_a)
            self.assertEqual(self.assertWorks(client, token_b)["id"], "u2")
            self.assertEqual(_stored_version(db, "u2"), 0)

    def test_logout_without_a_usable_token_is_204_and_bumps_nothing(self):
        from server.app.services.auth_service import create_access_token
        with _app(_user("u1", "a@example.com", token_version=3)) as (client, db):
            expired = create_access_token({"sub": "u1", "tv": 3}, expires_delta=timedelta(seconds=-5))
            revoked = create_access_token({"sub": "u1", "tv": 2})
            unknown_user = create_access_token({"sub": "deleted-user", "tv": 0})
            cases = {
                "no token": {},
                "garbage": _auth("not-a-jwt"),
                "wrong signature": _auth(expired[:-4] + "AAAA"),
                "expired": _auth(expired),
                "already revoked": _auth(revoked),
                "deleted user": _auth(unknown_user),
            }
            for name, headers in cases.items():
                with self.subTest(name):
                    r = client.post("/api/auth/logout", headers=headers)
                    self.assertEqual(r.status_code, 204, r.text)
            self.assertEqual(_stored_version(db, "u1"), 3)


class TestPasswordChanges(_Base):
    def test_change_password_revokes_old_tokens_and_returns_a_working_one(self):
        with _app(_user("u1", "a@example.com")) as (client, db):
            this_device, other_device = _login(client, "a@example.com"), _login(client, "a@example.com")
            r = client.post("/api/users/me/change-password", headers=_auth(this_device),
                            json={"current_password": OLD_PASSWORD, "new_password": NEW_PASSWORD})
            self.assertEqual(r.status_code, 200, r.text)
            body = r.json()
            self.assertEqual(set(body), {"access_token", "token_type", "expires_in"})
            self.assertEqual(body["token_type"], "bearer")
            self.assertEqual(_stored_version(db, "u1"), 1)

            self.assertRevoked(client, this_device)
            self.assertRevoked(client, other_device)
            self.assertWorks(client, body["access_token"])
            self.assertWorks(client, _login(client, "a@example.com", NEW_PASSWORD))

    def test_wrong_current_password_changes_nothing(self):
        with _app(_user("u1", "a@example.com")) as (client, db):
            token = _login(client, "a@example.com")
            r = client.post("/api/users/me/change-password", headers=_auth(token),
                            json={"current_password": "Wrong123!", "new_password": NEW_PASSWORD})
            self.assertEqual(r.status_code, 400)
            self.assertEqual(_stored_version(db, "u1"), 0)
            self.assertWorks(client, token)

    def test_first_password_revokes_old_tokens_and_returns_a_working_one(self):
        from server.app.services.auth_service import login_response
        user = _user("g1", "g@example.com", password=None)  # Google-only, no password yet
        with _app(user) as (client, db):
            this_device = login_response(user).access_token   # as /api/auth/google issues it
            other_device = login_response(user).access_token
            self.assertWorks(client, this_device)

            r = client.post("/api/users/me/change-password", headers=_auth(this_device),
                            json={"new_password": NEW_PASSWORD})
            self.assertEqual(r.status_code, 200, r.text)
            new_token = r.json()["access_token"]

            self.assertRevoked(client, this_device)
            self.assertRevoked(client, other_device)
            self.assertTrue(self.assertWorks(client, new_token)["has_password"])

    def test_reset_confirm_revokes_old_tokens_and_logs_in_at_the_new_version(self):
        reset_token = "reset-link-token-value"
        with _app(_user("u1", "a@example.com", verified=True)) as (client, db):
            device1, device2 = _login(client, "a@example.com"), _login(client, "a@example.com")
            db.password_reset_tokens.docs.append({
                "_id": "u1",
                "token_hash": hashlib.sha256(reset_token.encode()).hexdigest(),
                "request_id": "r1",
                "expires_at": datetime.now(timezone.utc) + timedelta(minutes=30),
            })
            r = client.post("/api/auth/password-reset/confirm",
                            json={"token": reset_token, "new_password": NEW_PASSWORD})
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(_stored_version(db, "u1"), 1)

            self.assertRevoked(client, device1)
            self.assertRevoked(client, device2)
            self.assertWorks(client, r.json()["access_token"])


class TestTokensWithoutVersion(_Base):
    def test_token_issued_before_this_change_works_until_the_first_bump(self):
        from server.app.services.auth_service import create_access_token
        # An existing user (no token_version field) holding a token without the "tv" claim.
        with _app(_user("u1", "a@example.com")) as (client, db):
            legacy = create_access_token({"sub": "u1", "email": "a@example.com"})
            self.assertWorks(client, legacy)
            self.assertWorks(client, _login(client, "a@example.com"))  # a new token, tv 0

            other = _login(client, "a@example.com")
            client.post("/api/auth/logout", headers=_auth(other))
            self.assertRevoked(client, legacy)

    def test_new_tokens_carry_the_current_version(self):
        from jose import jwt
        with _app(_user("u1", "a@example.com", token_version=7)) as (client, _db):
            claims = jwt.get_unverified_claims(_login(client, "a@example.com"))
        self.assertEqual(claims["tv"], 7)


class TestLoginResponse(_Base):
    def test_no_email_claim_and_expires_in_follows_the_setting(self):
        from jose import jwt
        import server.app.services.auth_service as auth_service
        with (
            _app(_user("u1", "a@example.com")) as (client, _db),
            patch.object(auth_service.settings, "JWT_EXPIRATION_SECONDS", 3600),
        ):
            body = client.post("/api/auth/login",
                               json={"email": "a@example.com", "password": OLD_PASSWORD}).json()
        claims = jwt.get_unverified_claims(body["access_token"])
        self.assertEqual(set(claims), {"sub", "tv", "exp"})
        self.assertEqual(body["expires_in"], 3600)
        self.assertAlmostEqual(claims["exp"] - datetime.now(timezone.utc).timestamp(), 3600, delta=60)


class TestNothingSecretIsLogged(_Base):
    def test_no_token_or_password_in_logs(self):
        records = []

        class _Collect(logging.Handler):
            def emit(self, record):
                records.append(self.format(record))

        handler = _Collect(level=logging.DEBUG)
        root = logging.getLogger()
        old_level = root.level
        root.addHandler(handler)
        root.setLevel(logging.DEBUG)
        try:
            with _app(_user("u1", "a@example.com")) as (client, _db):
                t1, t2 = _login(client, "a@example.com"), _login(client, "a@example.com")
                r = client.post("/api/users/me/change-password", headers=_auth(t1),
                                json={"current_password": OLD_PASSWORD, "new_password": NEW_PASSWORD})
                fresh = r.json()["access_token"]
                client.get("/api/users/me", headers=_auth(t2))  # revoked: 401
                client.post("/api/auth/logout", headers=_auth(fresh))
                client.post("/api/auth/logout", headers=_auth(t2))
        finally:
            root.removeHandler(handler)
            root.setLevel(old_level)

        logged = "\n".join(records)
        for secret in (t1, t2, fresh, OLD_PASSWORD, NEW_PASSWORD, TEST_SECRET):
            self.assertNotIn(secret, logged)


if __name__ == "__main__":
    unittest.main()
