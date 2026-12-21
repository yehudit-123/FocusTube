"""Tests for Google sign-in token verification and account handling."""

import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from server.app.config import settings  # noqa: E402


@contextmanager
def _make_client(*, client_id="google-client-id", token_info=None, verify_error=None, user=None):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import server.app.routers.auth as auth_module
    import server.app.services.auth_service as auth_service

    app = FastAPI()
    db_mock = MagicMock()
    db_mock.users.find_one = AsyncMock(return_value=user)
    db_mock.users.insert_one = AsyncMock()
    db_mock.users.update_one = AsyncMock()
    verify_mock = MagicMock(return_value=token_info or {})
    if verify_error:
        verify_mock.side_effect = verify_error

    with (
        patch.object(auth_module.settings, "GOOGLE_CLIENT_ID", client_id),
        patch.object(auth_module, "get_db", return_value=db_mock),
        patch.object(auth_module.id_token, "verify_oauth2_token", new=verify_mock),
        patch.object(auth_service, "create_access_token", return_value="signed-token") as token_mock,
        # Never send real email from unit tests (.env may hold real SMTP credentials).
        patch.object(auth_module, "send_email_best_effort", new=AsyncMock(return_value=True)),
    ):
        app.include_router(auth_module.router)
        yield TestClient(app), db_mock, verify_mock, token_mock


class TestGoogleLogin(unittest.TestCase):
    def test_empty_client_id_returns_unavailable_without_verifying(self):
        with _make_client(client_id="") as (client, _db, verify, _token):
            response = client.post("/api/auth/google", json={"credential": "google-id-token"})

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["message"], "הכניסה עם Google אינה זמינה")
        verify.assert_not_called()

    def test_invalid_token_is_rejected(self):
        with _make_client(verify_error=ValueError("invalid token")) as (client, _db, verify, _token):
            response = client.post("/api/auth/google", json={"credential": "bad-token"})

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"]["message"], "ההתחברות עם Google נכשלה, נסי שוב")
        verify.assert_called_once()

    def test_unverified_google_email_is_rejected(self):
        token_info = {"email": "person@example.com", "email_verified": False}
        with _make_client(token_info=token_info) as (client, db, _verify, _token):
            response = client.post("/api/auth/google", json={"credential": "google-id-token"})

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"]["message"], "כתובת האימייל בחשבון Google אינה מאומתת")
        db.users.find_one.assert_not_awaited()

    def test_new_google_user_is_created_without_a_password(self):
        token_info = {
            "email": "New.User@Example.com",
            "email_verified": True,
            "name": "New User",
        }
        with _make_client(token_info=token_info) as (client, db, _verify, token_mock):
            response = client.post("/api/auth/google", json={"credential": "google-id-token"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "access_token": "signed-token",
            "token_type": "bearer",
            "expires_in": settings.JWT_EXPIRATION_SECONDS,
        })
        created_user = db.users.insert_one.await_args.args[0]
        self.assertEqual(created_user["email"], "new.user@example.com")
        self.assertEqual(created_user["display_name"], "New User")
        self.assertIsNone(created_user["password_hash"])
        self.assertTrue(created_user["email_verified"])
        self.assertIsInstance(created_user["created_at"], datetime)
        token_mock.assert_called_once_with({
            "sub": created_user["id"],
            "tv": 0,
        })

    def test_new_user_uses_email_prefix_when_google_name_is_missing(self):
        token_info = {"email": "prefix@example.com", "email_verified": True, "name": "  "}
        with _make_client(token_info=token_info) as (client, db, _verify, _token):
            response = client.post("/api/auth/google", json={"credential": "google-id-token"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(db.users.insert_one.await_args.args[0]["display_name"], "prefix")

    def test_existing_user_is_logged_in_and_marked_verified(self):
        existing_user = {
            "id": "existing-user",
            "email": "person@example.com",
            "display_name": "Person",
            "password_hash": "bcrypt-hash",
            "created_at": datetime.now(timezone.utc),
            "email_verified": False,
        }
        token_info = {"email": "Person@Example.com", "email_verified": True}
        with _make_client(token_info=token_info, user=existing_user) as (
            client,
            db,
            _verify,
            token_mock,
        ):
            response = client.post("/api/auth/google", json={"credential": "google-id-token"})

        self.assertEqual(response.status_code, 200)
        db.users.insert_one.assert_not_awaited()
        db.users.update_one.assert_awaited_once_with(
            {"id": "existing-user", "email_verified": {"$ne": True}},
            {"$set": {"email_verified": True}},
        )
        token_mock.assert_called_once_with({
            "sub": "existing-user",
            "tv": 0,
        })

    def test_password_login_with_google_only_user_returns_wrong_credentials(self):
        import server.app.routers.auth as auth_module

        google_user = {
            "id": "google-user",
            "email": "person@example.com",
            "password_hash": None,
        }
        with _make_client(user=google_user) as (client, db, _verify, _token):
            with (
                patch.object(auth_module.login_lockout, "locked_minutes_left", new=AsyncMock(return_value=None)),
                patch.object(auth_module.login_lockout, "register_failure", new=AsyncMock(return_value=1)),
            ):
                response = client.post(
                    "/api/auth/login",
                    json={"email": "person@example.com", "password": "password123"},
                )

        self.assertEqual(response.status_code, 401)
        self.assertIn("message", response.json()["detail"])
        db.users.insert_one.assert_not_awaited()

    def test_google_only_user_can_set_password_without_current_password(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        import server.app.routers.users as users_module
        from server.app.services.auth_service import get_current_user

        # Unverified: verified accounts change passwords through the reset link (403 here).
        google_user = {"id": "google-user", "email": "g@example.com", "password_hash": None,
                       "email_verified": False}
        app = FastAPI()

        async def _current_user():
            return google_user

        app.dependency_overrides[get_current_user] = _current_user
        db_mock = MagicMock()
        db_mock.users.update_one = AsyncMock()
        app.include_router(users_module.router)

        with (
            patch.object(users_module, "get_db", return_value=db_mock),
            patch.object(users_module, "hash_password", return_value="new-bcrypt-hash"),
        ):
            response = TestClient(app).post(
                "/api/users/me/change-password",
                json={"new_password": "NewPass123!"},
            )

        self.assertEqual(response.status_code, 200)
        db_mock.users.update_one.assert_awaited_once_with(
            {"id": "google-user"},
            {"$set": {"password_hash": "new-bcrypt-hash"}, "$inc": {"token_version": 1}},
        )
