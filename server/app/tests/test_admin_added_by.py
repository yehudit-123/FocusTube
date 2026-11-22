"""Tests for the admin-only "who added this video" fields on the shared library.

Run with:
    python.exe -m pytest server/app/tests/test_admin_added_by.py -v
"""

import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

EXTRA_KEYS = {"added_by_email", "added_at", "added_by_deleted"}
T_ADDED = datetime(2026, 11, 19, 14, 5)      # naive, as Mongo returns it
T_LEGACY = datetime(2026, 1, 2, 3, 4)


def _video(vid, **extra):
    doc = {
        "id": vid, "youtube_id": "yt" + vid, "title": "Video " + vid, "duration_seconds": 60.0,
        "categories": ["אחר"], "segments": [], "status": "ready", "failure_reason": None,
        "processed_at": None, "created_at": T_LEGACY, "last_retry_at": None,
    }
    doc.update(extra)
    return doc


VIDEOS = [
    _video("v1", added_by_user_id="adder-1", added_at=T_ADDED),   # adder exists
    _video("v2", added_by_user_id="gone-user", added_at=T_ADDED),  # adder deleted
    _video("v3"),                                                  # legacy: nothing stored
]
USERS = [{"id": "adder-1", "email": "adder@example.com"}]


class _AsyncIter:
    def __init__(self, docs):
        self._docs = iter(docs)

    def __aiter__(self):
        return self

    async def __anext__(self):
        try:
            return next(self._docs)
        except StopIteration:
            raise StopAsyncIteration


def _cursor(docs):
    c = MagicMock()
    c.to_list = AsyncMock(return_value=docs)
    c.sort = MagicMock(return_value=c)
    return c


def _user(email="admin@example.com", verified=True):
    return {"id": "me", "email": email, "display_name": "Me", "email_verified": verified,
            "created_at": datetime(2026, 1, 1)}


@contextmanager
def _client(current_user, admin_emails):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import server.app.routers.content as content_module
    from server.app.services.auth_service import get_current_user, get_optional_current_user

    db = MagicMock()
    db.videos.find = MagicMock(return_value=_cursor(VIDEOS))
    db.content.find = MagicMock(return_value=_cursor([]))
    db.users.find = MagicMock(side_effect=lambda *a, **k: _AsyncIter(
        [u for u in USERS if u["id"] in a[0]["id"]["$in"]]))

    app = FastAPI()

    async def _current_user():
        return current_user

    app.dependency_overrides[get_current_user] = _current_user
    app.dependency_overrides[get_optional_current_user] = _current_user
    app.include_router(content_module.router)
    with (
        patch.object(content_module, "get_db", return_value=db),
        patch.object(content_module, "recover_stuck_videos", new=AsyncMock()),
        patch.object(content_module.settings, "ADMIN_EMAILS", admin_emails),
    ):
        yield TestClient(app), db


def _library(current_user, admin_emails):
    with _client(current_user, admin_emails) as (client, db):
        r = client.get("/api/content?scope=all")
    return r, db


class TestAdminAddedBy(unittest.TestCase):
    def test_admin_gets_fields_from_one_batched_lookup(self):
        r, db = _library(_user(), "admin@example.com")
        self.assertEqual(r.status_code, 200)
        by_video = {e["video_id"]: e for e in r.json()}
        self.assertEqual(by_video["v1"]["added_by_email"], "adder@example.com")
        self.assertEqual(by_video["v1"]["added_at"], "2026-11-19T14:05:00")
        self.assertNotIn("added_by_deleted", by_video["v1"])
        # Deleted adder: flag, no email.
        self.assertIs(by_video["v2"]["added_by_deleted"], True)
        self.assertIsNone(by_video["v2"]["added_by_email"])
        # Legacy video: unknown adder, the video's own created_at.
        self.assertIsNone(by_video["v3"]["added_by_email"])
        self.assertEqual(by_video["v3"]["added_at"], "2026-01-02T03:04:00")
        self.assertNotIn("added_by_deleted", by_video["v3"])
        # One users query for all entries, asking only for id and email.
        db.users.find.assert_called_once()
        query, projection = db.users.find.call_args.args
        self.assertEqual(set(query["id"]["$in"]), {"adder-1", "gone-user"})
        self.assertEqual(projection, {"id": 1, "email": 1})
        # The adder's user id itself is never exposed.
        self.assertNotIn("adder-1", r.text)

    def test_non_admin_gets_no_such_fields_and_the_same_entries(self):
        admin, _ = _library(_user(), "admin@example.com")
        plain, db = _library(_user(email="someone@example.com"), "admin@example.com")
        self.assertEqual(plain.status_code, 200)
        for entry in plain.json():
            self.assertFalse(EXTRA_KEYS & set(entry), entry.keys())
        db.users.find.assert_not_called()
        # Admin entries are exactly the normal ones plus the extra keys.
        stripped = [{k: v for k, v in e.items() if k not in EXTRA_KEYS} for e in admin.json()]
        for a, p in zip(stripped, plain.json()):
            p = dict(p)
            a = dict(a)
            a.pop("user_id"), p.pop("user_id")  # the requesting user differs only by email here
            self.assertEqual(a, p)

    def test_unverified_admin_address_gets_nothing(self):
        r, db = _library(_user(verified=False), "admin@example.com")
        for entry in r.json():
            self.assertFalse(EXTRA_KEYS & set(entry))
        db.users.find.assert_not_called()

    def test_empty_admin_emails_means_nobody(self):
        r, _ = _library(_user(), "")
        for entry in r.json():
            self.assertFalse(EXTRA_KEYS & set(entry))

    def test_several_comma_separated_admins_trimmed_and_lowercased(self):
        setting = "  first@example.com , Admin@Example.COM  ,"
        for email in ("first@example.com", "ADMIN@example.com"):
            r, _ = _library(_user(email=email), setting)
            self.assertTrue(all("added_at" in e for e in r.json()), email)
        r, _ = _library(_user(email="third@example.com"), setting)
        self.assertFalse(any("added_at" in e for e in r.json()))

    def test_my_videos_scope_never_has_the_fields(self):
        with _client(_user(), "admin@example.com") as (client, _db):
            r = client.get("/api/content?scope=mine")
        self.assertEqual((r.status_code, r.json()), (200, []))


class TestFirstAdderStored(unittest.TestCase):
    @contextmanager
    def _add_client(self, existing_video):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        import server.app.routers.content as content_module
        from server.app.services.auth_service import get_current_user, get_optional_current_user

        db = MagicMock()
        db.videos.find_one = AsyncMock(return_value=existing_video)
        db.videos.insert_one = AsyncMock()
        db.videos.update_one = AsyncMock()
        db.videos.replace_one = AsyncMock()
        db.content.find_one = AsyncMock(return_value=None)
        db.content.insert_one = AsyncMock()
        db.deleted_videos.find_one = AsyncMock(return_value=None)

        app = FastAPI()

        async def _current_user():
            return {"id": "second-user", "email": "b@example.com"}

        app.dependency_overrides[get_current_user] = _current_user
        app.dependency_overrides[get_optional_current_user] = _current_user
        app.include_router(content_module.router)
        with (
            patch.object(content_module, "get_db", return_value=db),
            patch.object(content_module, "fetch_video_metadata", new=AsyncMock(return_value={"title": "T"})),
            # The queue and the YouTube Data API lookup are tested on their own.
            patch.object(content_module, "video_queue", new=MagicMock(
                precheck_new_processing=AsyncMock(), start_next_for_user=AsyncMock())),
            patch.object(content_module, "fetch_video_details", new=AsyncMock(return_value=None)),
        ):
            yield TestClient(app), db

    def test_new_video_stores_adder_id_and_time_only(self):
        with self._add_client(existing_video=None) as (client, db):
            r = client.post("/api/content", json={"url_or_id": "dQw4w9WgXcQ"})
        self.assertEqual(r.status_code, 201)
        doc = db.videos.insert_one.await_args.args[0]
        self.assertEqual(doc["added_by_user_id"], "second-user")
        self.assertIsInstance(doc["added_at"], datetime)
        self.assertNotIn("b@example.com", str(doc))  # id only, never the email
        # Not leaked to the (non-admin) response either.
        self.assertNotIn("added_by_user_id", r.text)

    def test_later_adder_does_not_overwrite_the_first(self):
        first = _video("v1", youtube_id="dQw4w9WgXcQ", added_by_user_id="first-user", added_at=T_ADDED)
        with self._add_client(existing_video=first) as (client, db):
            r = client.post("/api/content", json={"url_or_id": "dQw4w9WgXcQ"})
        self.assertEqual(r.status_code, 201)
        db.videos.insert_one.assert_not_awaited()
        db.videos.update_one.assert_not_awaited()
        db.videos.replace_one.assert_not_awaited()
        db.content.insert_one.assert_awaited_once()  # only the second user's own link
        self.assertNotIn("first-user", r.text)


if __name__ == "__main__":
    unittest.main()
