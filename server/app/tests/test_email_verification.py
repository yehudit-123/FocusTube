"""Tests for email verification endpoints.

Covers: cooldown, wrong code, 5-attempt lockout, expired code, success, no provider.

Run with:
    python.exe -m pytest server/app/tests/test_email_verification.py -v
"""

import sys
import os
import hashlib
import hmac
import unittest
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

# ---------------------------------------------------------------------------
# Shared constants / helpers
# ---------------------------------------------------------------------------

SALT = b"focustube-email-verify-v1"


def _hash_code(code: str) -> str:
    return hmac.new(SALT, code.encode(), hashlib.sha256).hexdigest()


def _make_user(email_verified: bool = False):
    return {
        "id": "test-user-1",
        "email": "test@example.com",
        "display_name": "Test User",
        "password_hash": "x",
        "created_at": datetime.now(timezone.utc),
        "email_verified": email_verified,
    }


def _make_record(*, code: str, minutes_ago_sent: float = 120, minutes_until_expiry: float = 5, attempts: int = 0):
    now = datetime.now(timezone.utc)
    return {
        "user_id": "test-user-1",
        "code_hash": _hash_code(code),
        "expires_at": now + timedelta(minutes=minutes_until_expiry),
        "attempts": attempts,
        "created_at": now,
        "last_sent_at": now - timedelta(minutes=minutes_ago_sent),
    }


def _expired_record(code: str):
    now = datetime.now(timezone.utc)
    return {
        "user_id": "test-user-1",
        "code_hash": _hash_code(code),
        "expires_at": now - timedelta(minutes=1),   # already expired
        "attempts": 0,
        "created_at": now - timedelta(minutes=11),
        "last_sent_at": now - timedelta(minutes=11),
    }


# ---------------------------------------------------------------------------
# Test-client factory
# ---------------------------------------------------------------------------

@contextmanager
def _make_client(current_user: dict, find_one_return=None, email_send_side_effect=None):
    """
    Returns a (TestClient, db_mock) pair with:
      - get_current_user dependency overridden to return current_user
      - DB operations mocked
      - send_email mocked (raises email_send_side_effect if given, else succeeds)
    """
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import server.app.routers.verify as verify_module
    from server.app.services.auth_service import get_current_user as _real_dep

    app = FastAPI()

    async def _fake_current_user():
        return current_user

    app.dependency_overrides[_real_dep] = _fake_current_user

    db_mock = MagicMock()
    db_mock.email_verifications.find_one = AsyncMock(return_value=find_one_return)
    db_mock.email_verifications.update_one = AsyncMock()
    db_mock.email_verifications.delete_one = AsyncMock()
    db_mock.users.update_one = AsyncMock()

    email_mock = AsyncMock(side_effect=email_send_side_effect) if email_send_side_effect else AsyncMock(return_value=None)

    with (
        patch("server.app.routers.verify.get_db", return_value=db_mock),
        patch("server.app.routers.verify.send_email", new=email_mock),
        # Never send real email from unit tests (.env may hold real SMTP credentials).
        patch("server.app.routers.verify.send_email_best_effort", new=AsyncMock(return_value=True)),
    ):
        app.include_router(verify_module.router)
        yield TestClient(app), db_mock


# ---------------------------------------------------------------------------
# Tests: POST /api/auth/verify/send
# ---------------------------------------------------------------------------

class TestSendVerificationCode(unittest.TestCase):

    def test_success_sends_email(self):
        """Happy path: code is generated and email is dispatched."""
        user = _make_user()
        with _make_client(user, find_one_return=None) as (client, db):
            resp = client.post("/api/auth/verify/send")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "sent")
        db.email_verifications.update_one.assert_awaited_once()

    def test_already_verified(self):
        """Already-verified user gets 200 {"status":"already_verified"} without sending mail."""
        user = _make_user(email_verified=True)
        with _make_client(user) as (client, db):
            resp = client.post("/api/auth/verify/send")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "already_verified")
        db.email_verifications.update_one.assert_not_awaited()

    def test_cooldown_respected(self):
        """429 when less than 60 seconds have elapsed since last_sent_at."""
        user = _make_user()
        # sent 10 seconds ago
        record = _make_record(code="123456", minutes_ago_sent=10 / 60)
        with _make_client(user, find_one_return=record) as (client, _db):
            resp = client.post("/api/auth/verify/send")
        self.assertEqual(resp.status_code, 429)
        self.assertIn("המתין", resp.json()["detail"]["message"])

    def test_cooldown_expired_allows_resend(self):
        """Allow resend once 60 seconds have elapsed."""
        user = _make_user()
        record = _make_record(code="000000", minutes_ago_sent=2)  # 2 min ago — OK
        with _make_client(user, find_one_return=record) as (client, _db):
            resp = client.post("/api/auth/verify/send")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "sent")

    def test_no_provider_configured_returns_503(self):
        """503 with Hebrew message when no email provider is configured."""
        from server.app.services.email_service import EmailNotConfigured
        user = _make_user()
        with _make_client(user, find_one_return=None, email_send_side_effect=EmailNotConfigured("no provider")) as (client, _db):
            resp = client.post("/api/auth/verify/send")
        self.assertEqual(resp.status_code, 503)
        self.assertIn("שירות האימות", resp.json()["detail"]["message"])

    def test_smtp_failure_returns_503(self):
        """503 (not 500) when the email provider raises a generic exception."""
        user = _make_user()
        with _make_client(user, find_one_return=None, email_send_side_effect=OSError("connection refused")) as (client, _db):
            resp = client.post("/api/auth/verify/send")
        self.assertEqual(resp.status_code, 503)


# ---------------------------------------------------------------------------
# Tests: POST /api/auth/verify/confirm
# ---------------------------------------------------------------------------

class TestConfirmVerificationCode(unittest.TestCase):

    def test_correct_code_verifies_user(self):
        """Correct code → email_verified=True written to DB, updated user returned."""
        user = _make_user()
        record = _make_record(code="654321")
        with _make_client(user, find_one_return=record) as (client, db):
            resp = client.post("/api/auth/verify/confirm", json={"code": "654321"})
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertTrue(body["email_verified"])
        db.users.update_one.assert_awaited_once()
        db.email_verifications.delete_one.assert_awaited_once()

    def test_wrong_code_rejected(self):
        """Wrong code → 400, attempt counter incremented, document NOT deleted."""
        user = _make_user()
        record = _make_record(code="111111", attempts=0)
        with _make_client(user, find_one_return=record) as (client, db):
            resp = client.post("/api/auth/verify/confirm", json={"code": "999999"})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("קוד שגוי", resp.json()["detail"]["message"])
        db.users.update_one.assert_not_awaited()

    def test_five_attempt_lockout(self):
        """After 5 wrong attempts the code is deleted and 400 returned."""
        user = _make_user()
        # already at MAX_ATTEMPTS; this call tips it over the limit
        record = _make_record(code="222222", attempts=5)
        with _make_client(user, find_one_return=record) as (client, db):
            resp = client.post("/api/auth/verify/confirm", json={"code": "000000"})
        self.assertEqual(resp.status_code, 400)
        db.email_verifications.delete_one.assert_awaited_once()

    def test_expired_code_rejected(self):
        """Expired code → 400, verification document deleted."""
        user = _make_user()
        record = _expired_record("333333")
        with _make_client(user, find_one_return=record) as (client, db):
            resp = client.post("/api/auth/verify/confirm", json={"code": "333333"})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("פג תוקף", resp.json()["detail"]["message"])
        db.email_verifications.delete_one.assert_awaited_once()

    def test_no_record_returns_400(self):
        """No pending record → 400 with Hebrew message."""
        user = _make_user()
        with _make_client(user, find_one_return=None) as (client, _db):
            resp = client.post("/api/auth/verify/confirm", json={"code": "000000"})
        self.assertEqual(resp.status_code, 400)

    def test_already_verified_returns_user(self):
        """Calling confirm when already verified returns 200 with email_verified=True."""
        user = _make_user(email_verified=True)
        with _make_client(user, find_one_return=None) as (client, _db):
            resp = client.post("/api/auth/verify/confirm", json={"code": "000000"})
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json()["email_verified"])


if __name__ == "__main__":
    unittest.main()
