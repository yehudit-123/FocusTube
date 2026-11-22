"""Tests for admin deletion of any shared video, and how sessions behave afterwards.

Run with:
    python.exe -m pytest server/app/tests/test_admin_delete_video.py -v
"""

import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

ADMIN = "admin@example.com"
VIDEO = {"id": "v1", "youtube_id": "yt1", "title": "Healthy", "status": "ready"}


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


def _user(email=ADMIN, verified=True):
    return {"id": "me", "email": email, "display_name": "Me", "email_verified": verified,
            "created_at": datetime(2026, 1, 1)}


def _app(router, current_user):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from server.app.services.auth_service import get_current_user

    app = FastAPI()

    async def _current_user():
        return current_user

    app.dependency_overrides[get_current_user] = _current_user
    app.include_router(router)
    return TestClient(app)


@contextmanager
def _admin_client(current_user, video=VIDEO, links=("c-a", "c-b")):
    import server.app.routers.admin as admin_module
    from server.app.services import auth_service

    db = MagicMock()
    db.videos.find_one = AsyncMock(return_value=video)
    db.videos.delete_one = AsyncMock()
    db.content.find = MagicMock(return_value=_AsyncIter([{"id": i} for i in links]))
    db.content.delete_many = AsyncMock()
    db.classes.update_many = AsyncMock()
    db.sessions.update_many = AsyncMock()
    db.deleted_videos.delete_many = AsyncMock()
    with (
        patch.object(admin_module, "get_db", return_value=db),
        patch.object(auth_service.settings, "ADMIN_EMAILS", ADMIN),
    ):
        yield _app(admin_module.router, current_user), db


class TestAdminDeleteVideo(unittest.TestCase):
    def test_admin_deletes_a_healthy_video_everywhere_and_keeps_sessions(self):
        with _admin_client(_user()) as (client, db):
            r = client.delete("/api/admin/videos/v1")
        self.assertEqual((r.status_code, r.json()), (200, {"message": "הסרטון נמחק לכל המשתמשים"}))
        refs = ["lib-v1", "c-a", "c-b"]
        # Sessions are only marked, never deleted.
        db.sessions.update_many.assert_awaited_once_with(
            {"$or": [{"youtube_id": "yt1"}, {"content_id": {"$in": refs}}]},
            {"$set": {"video_removed": True}},
        )
        self.assertFalse(hasattr(db.sessions, "delete_many") and db.sessions.delete_many.called)
        db.videos.delete_one.assert_awaited_once_with({"id": "v1"})
        db.content.delete_many.assert_awaited_once_with({"video_id": "v1"})
        flt, update = db.classes.update_many.await_args.args
        self.assertEqual(update, {"$pull": {"content_ids": {"$in": refs}, "removed_content_ids": {"$in": refs}}})
        # No tombstone: an old one for this youtube id is removed so a re-add starts fresh.
        db.deleted_videos.delete_many.assert_awaited_once_with({"youtube_id": "yt1"})

    def test_non_admin_gets_403_and_nothing_changes(self):
        for user in (_user(email="someone@example.com"), _user(verified=False)):
            with _admin_client(user) as (client, db):
                r = client.delete("/api/admin/videos/v1")
            self.assertEqual(r.status_code, 403)
            self.assertEqual(r.json(), {"detail": {"message": "פעולה זו מותרת למנהלים בלבד"}})
            db.videos.find_one.assert_not_awaited()
            db.videos.delete_one.assert_not_awaited()
            db.sessions.update_many.assert_not_awaited()

    def test_unknown_video_is_404(self):
        with _admin_client(_user(), video=None) as (client, db):
            r = client.delete("/api/admin/videos/nope")
        self.assertEqual(r.status_code, 404)
        db.videos.delete_one.assert_not_awaited()


def _session(**extra):
    doc = {
        "id": "s1", "user_id": "me", "content_id": "c-a", "video_title": "Stored title",
        "youtube_id": "yt1", "started_at": datetime(2026, 11, 1, tzinfo=timezone.utc), "ended_at": None,
        "is_active": True, "reading_count": 3, "average_score": 0.5, "total_score_sum": 1.5,
        "readings": [], "pause_events": [],
    }
    doc.update(extra)
    return doc


class TestSessionsAfterDeletion(unittest.TestCase):
    @contextmanager
    def _client(self, session):
        import server.app.routers.sessions as sessions_module

        cursor = MagicMock()
        cursor.sort = MagicMock(return_value=cursor)
        cursor.to_list = AsyncMock(return_value=[session])
        db = MagicMock()
        db.sessions.find = MagicMock(return_value=cursor)
        db.sessions.find_one = AsyncMock(return_value=session)
        db.sessions.update_one = AsyncMock(return_value=MagicMock(matched_count=0))
        db.content.find_one = AsyncMock(return_value=None)   # links were deleted
        db.videos.find_one = AsyncMock(return_value=None)    # video was deleted
        with patch.object(sessions_module, "get_db", return_value=db):
            yield _app(sessions_module.router, _user(email="student@example.com")), db

    def test_history_and_session_show_removed_title_with_the_same_shape(self):
        normal = None
        with self._client(_session()) as (client, _db):
            normal = client.get("/api/sessions/s1").json()
        with self._client(_session(video_removed=True)) as (client, _db):
            listed = client.get("/api/sessions")
            single = client.get("/api/sessions/s1")
        self.assertEqual((listed.status_code, single.status_code), (200, 200))
        self.assertEqual(listed.json()[0]["video_title"], "הסרטון הוסר")
        self.assertEqual(single.json()["video_title"], "הסרטון הוסר")
        self.assertEqual(set(single.json()), set(normal))  # no new or missing fields
        self.assertEqual(single.json()["average_score"], 0.5)  # scores kept

    def test_session_in_progress_keeps_working_or_fails_clearly(self):
        with self._client(_session(video_removed=True)) as (client, _db):
            r_read = client.post("/api/sessions/s1/readings", json={"position": 10, "score": 0.7})
            r_pause = client.post("/api/sessions/s1/pause", json={"position_seconds": 10, "action_taken": "paused"})
            r_answer = client.post("/api/sessions/s1/answer", json={
                "segment_index": 0, "question_index": 0, "selected_option_index": 1, "position_seconds": 10})
            r_end = client.post("/api/sessions/s1/end")
        self.assertEqual(r_read.status_code, 200)
        self.assertEqual(r_pause.status_code, 200)
        self.assertEqual(r_end.status_code, 200)
        self.assertEqual(r_answer.status_code, 404)
        self.assertEqual(r_answer.json(), {"detail": {"message": "הסרטון הוסר"}})

    def test_quiz_on_an_unmarked_session_whose_video_is_gone_says_removed(self):
        # lib- session created before marking existed / video missing: same clear message.
        with self._client(_session(content_id="lib-v1")) as (client, _db):
            r = client.post("/api/sessions/s1/answer", json={
                "segment_index": 0, "question_index": 0, "selected_option_index": 1, "position_seconds": 10})
        self.assertEqual(r.json(), {"detail": {"message": "הסרטון הוסר"}})


class TestOldDeleteEndpointUnchanged(unittest.TestCase):
    @contextmanager
    def _client(self, video, link=True, deleted_count=1):
        import server.app.routers.videos as videos_module

        db = MagicMock()
        db.content.find_one = AsyncMock(return_value={"id": "c-me"} if link else None)
        db.videos.find_one = AsyncMock(return_value=video)
        db.videos.delete_one = AsyncMock(return_value=MagicMock(deleted_count=deleted_count))
        db.deleted_videos.update_one = AsyncMock()
        db.content.delete_one = AsyncMock()
        with patch.object(videos_module, "get_db", return_value=db):
            # Even an admin keeps the old rules on the old endpoint.
            yield _app(videos_module.router, _user()), db

    def test_healthy_video_still_409_on_old_endpoint(self):
        with self._client(VIDEO, deleted_count=0) as (client, db):
            r = client.delete("/api/videos/v1")
        self.assertEqual((r.status_code, r.json()), (409, {"detail": {"message": "ניתן למחוק רק סרטון פגום"}}))
        db.videos.delete_one.assert_awaited_once_with({"id": "v1", "status": "questions_failed"})
        db.deleted_videos.update_one.assert_not_awaited()

    def test_not_linked_still_404(self):
        with self._client(VIDEO, link=False) as (client, db):
            r = client.delete("/api/videos/v1")
        self.assertEqual(r.status_code, 404)

    def test_faulty_video_still_deleted_with_tombstone_and_own_link_only(self):
        faulty = dict(VIDEO, status="questions_failed")
        with self._client(faulty) as (client, db):
            r = client.delete("/api/videos/v1")
        self.assertEqual((r.status_code, r.json()), (200, {"message": "הסרטון נמחק מהמאגר"}))
        db.deleted_videos.update_one.assert_awaited_once()
        db.content.delete_one.assert_awaited_once_with({"id": "c-me"})


class TestReaddAfterAdminDeletion(unittest.TestCase):
    def test_readd_is_a_first_creation_with_the_new_adder(self):
        from server.app.routers import content as content_module

        db = MagicMock()
        db.videos.find_one = AsyncMock(return_value=None)         # deleted
        db.deleted_videos.find_one = AsyncMock(return_value=None)  # no tombstone left
        db.videos.insert_one = AsyncMock()
        db.content.find_one = AsyncMock(return_value=None)
        db.content.insert_one = AsyncMock()
        with (
            patch.object(content_module, "get_db", return_value=db),
            patch.object(content_module, "fetch_video_metadata", new=AsyncMock(return_value={"title": "T"})),
            # The queue and the YouTube Data API lookup are tested on their own.
            patch.object(content_module, "video_queue", new=MagicMock(
                precheck_new_processing=AsyncMock(), start_next_for_user=AsyncMock())),
            patch.object(content_module, "fetch_video_details", new=AsyncMock(return_value=None)),
        ):
            r = _app(content_module.router, {"id": "new-adder", "email": "n@example.com"}).post(
                "/api/content", json={"url_or_id": "dQw4w9WgXcQ"})
        self.assertEqual(r.status_code, 201)
        doc = db.videos.insert_one.await_args.args[0]
        self.assertEqual(doc["added_by_user_id"], "new-adder")
        self.assertIsInstance(doc["added_at"], datetime)
        self.assertNotEqual(doc["id"], "v1")  # a fresh id, nothing old is revived


if __name__ == "__main__":
    unittest.main()
