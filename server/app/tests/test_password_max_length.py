"""Password length rules: at most PASSWORD_MAX_LENGTH characters wherever a password is created
(422, validated before hashing), and login never crashes on a password bcrypt cannot handle.

Run with:
    python.exe -m pytest server/app/tests/test_password_max_length.py -v
"""

import os
import sys
import unittest
from contextlib import contextmanager
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from server.app.models.user import PASSWORD_MAX_LENGTH, PASSWORD_TOO_LONG_MESSAGE  # noqa: E402

OK_20 = "Abcdefgh1234567890!x"           # exactly 20 characters
TOO_LONG_21 = OK_20 + "y"                # 21 characters
HEBREW_20 = "סיסמהארוכהבעברית1234"        # 20 characters, 36 UTF-8 bytes
EMOJI_20 = "a1" + "\U0001F600" * 18      # 20 characters, 74 UTF-8 bytes (over bcrypt's 72)


def _db():
    db = MagicMock()
    db.users.find_one = AsyncMock(return_value=None)
    db.users.insert_one = AsyncMock()
    db.users.update_one = AsyncMock()
    db.password_reset_tokens.find_one = AsyncMock(return_value=None)
    return db


@contextmanager
def _client(user=None):
    from fastapi.testclient import TestClient
    import server.app.routers.auth as auth_module
    import server.app.routers.password_reset as pr_module
    import server.app.routers.users as users_module
    from server.app.main import app
    from server.app.services.auth_service import get_current_user

    async def _current_user():
        return user

    app.dependency_overrides[get_current_user] = _current_user
    hasher = MagicMock(return_value="new-bcrypt-hash")
    db = _db()
    try:
        with (
            patch.object(auth_module, "get_db", return_value=db),
            patch.object(users_module, "get_db", return_value=db),
            patch.object(pr_module, "get_db", return_value=db),
            patch.object(auth_module, "hash_password", hasher),
            patch.object(users_module, "hash_password", hasher),
            patch.object(pr_module, "hash_password", hasher),
        ):
            # No lifespan (no "with"), so no database connection is attempted.
            yield TestClient(app, raise_server_exceptions=False), hasher
    finally:
        app.dependency_overrides.pop(get_current_user, None)


GOOGLE_ONLY = {"id": "g1", "email": "g@example.com", "password_hash": None, "email_verified": False}

# Every endpoint that creates a password: (url, body builder, current user).
CREATE_ENDPOINTS = {
    "register": ("/api/auth/register",
                 lambda pw: {"email": "a@example.com", "password": pw, "display_name": "Ab"}, None),
    "first password (Google-only)": ("/api/users/me/change-password",
                                     lambda pw: {"new_password": pw}, GOOGLE_ONLY),
    "change password": ("/api/users/me/change-password",
                        lambda pw: {"current_password": "whatever", "new_password": pw},
                        {**GOOGLE_ONLY, "password_hash": "stored-hash"}),
    # The token is unknown, so an accepted password gets 400 (invalid link) without hashing.
    "reset confirm": ("/api/auth/password-reset/confirm",
                      lambda pw: {"token": "t" * 32, "new_password": pw}, None),
}


class TestPasswordMaxLength(unittest.TestCase):
    def test_limit_is_20(self):
        self.assertEqual(PASSWORD_MAX_LENGTH, 20)
        self.assertEqual((len(OK_20), len(TOO_LONG_21), len(HEBREW_20)), (20, 21, 20))

    def _assert_rejected(self, name, password):
        url, body, user = CREATE_ENDPOINTS[name]
        with _client(user) as (client, hasher):
            r = client.post(url, json=body(password))
        self.assertEqual(r.status_code, 422, f"{name}: {r.text}")
        data = r.json()
        self.assertEqual(set(data), {"message", "details"})
        self.assertIn(PASSWORD_TOO_LONG_MESSAGE, data["message"])
        self.assertNotIn(password, r.text)
        hasher.assert_not_called()

    def _assert_accepted(self, name, password):
        url, body, user = CREATE_ENDPOINTS[name]
        with (
            _client(user) as (client, hasher),
            patch("server.app.routers.users.verify_password", return_value=True),
        ):
            r = client.post(url, json=body(password))
        self.assertNotEqual(r.status_code, 422, f"{name}: {r.text}")
        self.assertLess(r.status_code, 500, f"{name}: {r.text}")
        if name == "reset confirm":
            self.assertEqual(r.status_code, 400)
        else:
            self.assertIn(r.status_code, (200, 201), f"{name}: {r.text}")
            hasher.assert_called_once_with(password)

    def test_21_characters_rejected_everywhere(self):
        for name in CREATE_ENDPOINTS:
            with self.subTest(name):
                self._assert_rejected(name, TOO_LONG_21)

    def test_very_long_password_rejected_everywhere(self):
        for name in CREATE_ENDPOINTS:
            with self.subTest(name):
                self._assert_rejected(name, "Ab1!" * 2500)

    def test_20_characters_accepted_everywhere(self):
        for name in CREATE_ENDPOINTS:
            for pw in (OK_20, HEBREW_20):
                with self.subTest(name, password=pw):
                    self._assert_accepted(name, pw)

    def test_21_hebrew_characters_rejected(self):
        self._assert_rejected("register", HEBREW_20 + "א")

    def test_20_characters_over_bcrypt_bytes_rejected_not_500(self):
        self._assert_rejected("register", EMOJI_20)


class TestLoginWithVeryLongPassword(unittest.TestCase):
    def _login(self, password, user):
        from fastapi.testclient import TestClient
        import server.app.routers.auth as auth_module
        from server.app.main import app
        from server.app.services import login_lockout

        db = _db()
        db.users.find_one = AsyncMock(return_value=user)
        with (
            patch.object(auth_module, "get_db", return_value=db),
            patch.object(login_lockout, "locked_minutes_left", AsyncMock(return_value=None)),
            patch.object(login_lockout, "register_failure", AsyncMock(return_value=1)) as failure,
            patch("bcrypt.checkpw") as checkpw,
        ):
            r = TestClient(app, raise_server_exceptions=False).post(
                "/api/auth/login", json={"email": "a@example.com", "password": password})
        return r, failure, checkpw, login_lockout

    def test_very_long_password_is_a_wrong_password(self):
        from server.app.services.auth_service import hash_password
        user = {"id": "u1", "email": "a@example.com", "password_hash": hash_password("Short123!")}
        for password in ("x" * 73, "Ab1!" * 2500, "א" * 37):  # all over 72 bytes
            with self.subTest(length=len(password)):
                r, failure, checkpw, lockout = self._login(password, user)
                self.assertEqual(r.status_code, 401, r.text)
                self.assertEqual(r.json(), {"detail": {"message": lockout.failure_message(1)}})
                self.assertNotIn(password, r.text)
                failure.assert_awaited_once()
                checkpw.assert_not_called()

    def test_login_does_not_enforce_the_20_limit(self):
        # An existing 30-character password (under 72 bytes) still reaches bcrypt.
        r, _failure, checkpw, _ = self._login("x" * 30, {"id": "u1", "password_hash": "$2b$12$h"})
        checkpw.assert_called_once()


if __name__ == "__main__":
    unittest.main()
