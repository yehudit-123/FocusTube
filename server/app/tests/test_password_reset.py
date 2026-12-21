"""Tests for password reset by email link, the change-password rule for verified users,
and the reset / password-changed email HTML. The provider and the database are mocked.

Run with:
    python.exe -m pytest server/app/tests/test_password_reset.py -v
"""

import hashlib
import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from pymongo.errors import DuplicateKeyError  # noqa: E402

from server.app.services import notification_emails  # noqa: E402
from server.app.services.auth_service import hash_password  # noqa: E402

REQUEST_URL = "/api/auth/password-reset/request"
CONFIRM_URL = "/api/auth/password-reset/confirm"
VALIDATE_URL = "/api/auth/password-reset/validate"
STRONG = "NewPass123!"
SENT_BODY = {"status": "sent", "message": "נשלח לך מייל עם קישור לאיפוס סיסמה, בדוק את תיבת המייל שלך"}


def _sha(v: str) -> str:
    return hashlib.sha256(v.encode()).hexdigest()


def _user(verified=True, password="OldPass123!"):
    return {
        "id": "u1",
        "email": "person@example.com",
        "display_name": "Dana",
        "password_hash": hash_password(password) if password else None,
        "created_at": datetime.now(timezone.utc),
        "email_verified": verified,
    }


def _db(user=None, token_record=None, slot_taken=False, claim_ok=True, slot_expires_at=None):
    db = MagicMock()
    db.users.find_one = AsyncMock(return_value=user)
    db.users.update_one = AsyncMock()
    if slot_taken:
        db.password_reset_requests.insert_one = AsyncMock(side_effect=DuplicateKeyError("dup"))
        db.password_reset_requests.update_one = AsyncMock(return_value=MagicMock(modified_count=0))
    else:
        db.password_reset_requests.insert_one = AsyncMock()
    db.password_reset_requests.find_one = AsyncMock(
        return_value={"expires_at": slot_expires_at} if slot_expires_at else None)
    db.password_reset_requests.delete_one = AsyncMock()
    db.password_reset_tokens.replace_one = AsyncMock()
    db.password_reset_tokens.delete_one = AsyncMock()
    db.password_reset_tokens.find_one = AsyncMock(return_value=token_record)
    db.password_reset_tokens.find_one_and_delete = AsyncMock(return_value=token_record if claim_ok else None)
    db.login_attempts.delete_one = AsyncMock()
    return db


@contextmanager
def _client(db, *, configured=True, send_result=True):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import server.app.routers.password_reset as pr
    from server.app.main import validation_exception_handler
    from fastapi.exceptions import RequestValidationError

    app = FastAPI()
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.include_router(pr.router)
    send = AsyncMock(return_value=send_result)
    with (
        patch.object(pr, "get_db", return_value=db),
        patch.object(pr, "email_provider_configured", return_value=configured),
        patch.object(pr, "send_email_best_effort", new=send),
        patch.object(pr.settings, "APP_BASE_URL", "https://focustube.example"),
    ):
        yield TestClient(app), send


class TestResetRequest(unittest.TestCase):
    def test_no_provider_returns_503_before_touching_anything(self):
        db = _db(user=_user())
        with _client(db, configured=False) as (client, send):
            r = client.post(REQUEST_URL, json={"email": "person@example.com"})
        self.assertEqual(r.status_code, 503)
        self.assertEqual(r.json(), {"detail": {"message": "שירות איפוס הסיסמה אינו זמין כרגע"}})
        db.password_reset_requests.insert_one.assert_not_awaited()
        db.users.find_one.assert_not_awaited()
        send.assert_not_awaited()

    def test_verified_user_gets_one_link_and_only_the_hash_is_stored(self):
        db = _db(user=_user())
        with _client(db) as (client, send):
            r = client.post(REQUEST_URL, json={"email": "  Person@Example.com "})
        self.assertEqual((r.status_code, r.json()), (200, SENT_BODY))
        send.assert_awaited_once()
        to, _subject, html = send.await_args.args
        self.assertEqual(to, "person@example.com")
        href = html.split('href="', 1)[1].split('"', 1)[0]
        self.assertTrue(href.startswith("https://focustube.example/reset-password?token="))
        token = parse_qs(urlparse(href).query)["token"][0]
        stored = db.password_reset_tokens.replace_one.await_args.args
        self.assertEqual(stored[0], {"_id": "u1"})
        self.assertEqual(stored[1]["token_hash"], _sha(token))
        self.assertNotIn(token, str(stored))
        slot = db.password_reset_requests.insert_one.await_args.args[0]
        self.assertEqual(slot["_id"], _sha("person@example.com"))
        # Link and rate-limit entry: 60 minutes, expiring at the same moment.
        self.assertEqual(stored[1]["expires_at"], slot["expires_at"])
        self.assertEqual(stored[1]["expires_at"] - stored[1]["created_at"], timedelta(minutes=60))

    def test_unknown_email_gets_no_account_response_and_no_email(self):
        db = _db(user=None)
        with _client(db) as (client, send):
            r = client.post(REQUEST_URL, json={"email": "nobody@example.com"})
        self.assertEqual(r.status_code, 404)
        self.assertEqual(r.json(), {"detail": {"message": "לא קיים חשבון עבור כתובת מייל זו. אנא נסה שוב."}})
        db.password_reset_requests.insert_one.assert_not_awaited()
        send.assert_not_awaited()

    def test_unverified_account_gets_400_no_email_and_no_rate_limit_entry(self):
        db = _db(user=_user(verified=False))
        with _client(db) as (client, send):
            r = client.post(REQUEST_URL, json={"email": "person@example.com"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json(), {"detail": {"message": "לא ניתן לאפס סיסמה עבור חשבון מייל שלא אומת, אנו מצטערים!"}})
        db.password_reset_requests.insert_one.assert_not_awaited()
        db.password_reset_requests.update_one.assert_not_called()
        db.password_reset_tokens.replace_one.assert_not_awaited()
        send.assert_not_awaited()

    def test_second_request_within_the_hour_is_429_with_minutes_left(self):
        # Stored naive (as Mongo returns it): 41.5 minutes left -> rounded up to 42.
        left = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=41, seconds=30)
        db = _db(user=_user(), slot_taken=True, slot_expires_at=left)
        with _client(db) as (client, send):
            r = client.post(REQUEST_URL, json={"email": "person@example.com"})
        self.assertEqual(r.status_code, 429)
        detail = r.json()["detail"]
        self.assertEqual(detail["retry_after_minutes"], 42)
        self.assertEqual(
            detail["message"],
            "ניתן לאפס את הסיסמה פעם אחת לשעה, למייל זה נשלח כבר מייל איפוס סיסמה, "
            "אנא בדוק בתיבת הספאם או נסה בעוד 42 דקות.",
        )
        db.password_reset_tokens.replace_one.assert_not_awaited()
        send.assert_not_awaited()

    def test_rate_limited_message_uses_singular_minute(self):
        left = datetime.now(timezone.utc) + timedelta(seconds=20)
        db = _db(user=_user(), slot_taken=True, slot_expires_at=left)
        with _client(db) as (client, _send):
            detail = client.post(REQUEST_URL, json={"email": "person@example.com"}).json()["detail"]
        self.assertEqual(detail["retry_after_minutes"], 1)
        self.assertTrue(detail["message"].endswith("נסה בעוד דקה."))

    def test_failed_send_releases_this_requests_token_and_slot(self):
        db = _db(user=_user())
        with _client(db, send_result=False) as (client, _send):
            r = client.post(REQUEST_URL, json={"email": "person@example.com"})
        self.assertEqual((r.status_code, r.json()), (200, SENT_BODY))
        request_id = db.password_reset_requests.insert_one.await_args.args[0]["request_id"]
        db.password_reset_tokens.delete_one.assert_awaited_once_with({"_id": "u1", "request_id": request_id})
        db.password_reset_requests.delete_one.assert_awaited_once_with(
            {"_id": _sha("person@example.com"), "request_id": request_id})


class TestResetValidate(unittest.TestCase):
    def test_fresh_token_is_valid_and_not_consumed(self):
        db = _db(user=_user(), token_record={"_id": "u1", "token_hash": _sha("tok")})
        with _client(db) as (client, _send):
            r = client.post(VALIDATE_URL, json={"token": "tok"})
        self.assertEqual((r.status_code, r.json()), (200, {"valid": True}))
        flt = db.password_reset_tokens.find_one.await_args.args[0]
        self.assertEqual(flt["token_hash"], _sha("tok"))
        self.assertIn("$gt", flt["expires_at"])  # expired tokens never match
        db.password_reset_tokens.find_one_and_delete.assert_not_awaited()
        db.password_reset_tokens.delete_one.assert_not_awaited()

    def test_unknown_used_or_expired_token_is_400(self):
        db = _db(user=_user(), token_record=None)
        with _client(db) as (client, _send):
            r = client.post(VALIDATE_URL, json={"token": "garbage"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json(), {"detail": {"message": "הקישור אינו תקף או שפג תוקפו"}})


class TestResetConfirm(unittest.TestCase):
    def _record(self, token="tok"):
        return {"_id": "u1", "token_hash": _sha(token), "request_id": "r1"}

    def test_unknown_or_expired_token_returns_400(self):
        db = _db(user=_user(), token_record=None)
        with _client(db) as (client, _send):
            r = client.post(CONFIRM_URL, json={"token": "tok", "new_password": STRONG})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json(), {"detail": {"message": "הקישור אינו תקף או שפג תוקפו"}})

    def test_weak_password_is_422_and_token_untouched(self):
        db = _db(user=_user(), token_record=self._record())
        with _client(db) as (client, _send):
            r = client.post(CONFIRM_URL, json={"token": "tok", "new_password": "onlyletters"})
        self.assertEqual(r.status_code, 422)
        db.password_reset_tokens.find_one.assert_not_awaited()
        db.password_reset_tokens.find_one_and_delete.assert_not_awaited()

    def test_same_as_current_password_is_400_and_token_kept(self):
        db = _db(user=_user(password=STRONG), token_record=self._record())
        with _client(db) as (client, _send):
            r = client.post(CONFIRM_URL, json={"token": "tok", "new_password": STRONG})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json(), {"detail": {"message": "הסיסמה החדשה חייבת להיות שונה מהסיסמה הנוכחית"}})
        db.password_reset_tokens.find_one_and_delete.assert_not_awaited()
        db.users.update_one.assert_not_awaited()

    def test_success_sets_password_consumes_token_resets_lockout_and_logs_in(self):
        db = _db(user=_user(), token_record=self._record())
        with _client(db) as (client, send):
            r = client.post(CONFIRM_URL, json={"token": "tok", "new_password": STRONG})
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(set(body), {"access_token", "token_type", "expires_in"})
        from server.app.config import settings
        self.assertEqual((body["token_type"], body["expires_in"]), ("bearer", settings.JWT_EXPIRATION_SECONDS))
        db.password_reset_tokens.find_one_and_delete.assert_awaited_once()
        (flt, update), _ = db.users.update_one.await_args
        self.assertEqual(flt, {"id": "u1"})
        self.assertTrue(update["$set"]["password_hash"].startswith("$2"))
        db.login_attempts.delete_one.assert_awaited_once_with({"_id": "person@example.com"})
        send.assert_awaited_once()
        self.assertEqual(send.await_args.args[0], "person@example.com")

    def test_google_only_account_sets_first_password(self):
        db = _db(user=_user(password=None), token_record=self._record())
        with _client(db) as (client, _send):
            r = client.post(CONFIRM_URL, json={"token": "tok", "new_password": STRONG})
        self.assertEqual(r.status_code, 200)
        db.users.update_one.assert_awaited_once()

    def test_lost_race_for_the_token_changes_nothing(self):
        db = _db(user=_user(), token_record=self._record(), claim_ok=False)
        with _client(db) as (client, send):
            r = client.post(CONFIRM_URL, json={"token": "tok", "new_password": STRONG})
        self.assertEqual(r.status_code, 400)
        db.users.update_one.assert_not_awaited()
        send.assert_not_awaited()


class TestChangePasswordVerified(unittest.TestCase):
    def test_verified_user_gets_403_even_with_invalid_body(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        import server.app.routers.users as users_module
        from server.app.services.auth_service import get_current_user

        app = FastAPI()

        async def _current_user():
            return _user(verified=True)

        app.dependency_overrides[get_current_user] = _current_user
        app.include_router(users_module.router)
        db = MagicMock()
        db.users.update_one = AsyncMock()
        with patch.object(users_module, "get_db", return_value=db):
            client = TestClient(app)
            for body in ({"current_password": "OldPass123!", "new_password": STRONG}, {"new_password": "x"}):
                r = client.post("/api/users/me/change-password", json=body)
                self.assertEqual(r.status_code, 403)
                self.assertEqual(r.json()["detail"]["message"], users_module.VERIFIED_PASSWORD_CHANGE_MESSAGE)
        db.users.update_one.assert_not_awaited()


class TestResetEmailsHtml(unittest.TestCase):
    def test_reset_email_link_text_and_escaping(self):
        _, html = notification_emails.build_password_reset_email(
            "<script>x</script>", 'https://x.example/reset-password?token=a"><script>')
        self.assertNotIn("<script", html.lower())
        self.assertIn("&lt;script&gt;x&lt;/script&gt;", html)
        self.assertIn('href="https://x.example/reset-password?token=a&quot;&gt;&lt;script&gt;"', html)
        self.assertIn("60 דקות", html)
        self.assertNotIn("30 דקות", html)
        self.assertIn("פעם אחת", html)
        self.assertIn("ניתן להתעלם", html)

    def test_changed_email_has_no_link(self):
        _, html = notification_emails.build_password_changed_email("Dana", "<b>@x.com")
        self.assertIn("&lt;b&gt;@x.com", html)
        self.assertNotIn("<a ", html)
        self.assertIn("שונתה בהצלחה", html)


if __name__ == "__main__":
    unittest.main()
