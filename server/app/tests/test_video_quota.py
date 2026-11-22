"""Tests for the per-user quota on processing NEW videos, the 2-at-a-time queue,
restart/stuck recovery, the quota endpoint and the YouTube Data API lookup.

The database is an in-memory fake with Mongo's semantics for the operations used
(fake_mongo.py); YouTube, Gemini and the background processor are mocked.

Run with:
    python.exe -m pytest server/app/tests/test_video_quota.py -v
"""

import asyncio
import logging
import os
import sys
import unittest
from contextlib import ExitStack, contextmanager
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from fastapi import HTTPException  # noqa: E402

from server.app.services import video_processor, video_queue, video_quota, youtube_service  # noqa: E402
from server.app.services.transcript_service import TRANSCRIPT_SOURCE_GEMINI, TRANSCRIPT_SOURCE_YOUTUBE  # noqa: E402
from server.app.tests.fake_mongo import FakeDB  # noqa: E402

HOUR = 3600
CONTACT = "אם יש צורך, ניתן לפנות אלינו במייל: focustube.web@gmail.com"
T0 =datetime(2026, 11, 22, 10, 0, tzinfo=timezone.utc)  # 12:00 in Israel (UTC+2)
ADMIN = "admin@example.com"


def run(coro):
    return asyncio.run(coro)


class Clock:
    def __init__(self, now=T0):
        self.now = now

    def __call__(self):
        return self.now


@contextmanager
def env(clock=None, admin_emails=ADMIN, max_queued=10):
    """Patch time and settings; the background processor is a no-op mock."""
    clock = clock or Clock()
    process = AsyncMock()
    with ExitStack() as stack:
        stack.enter_context(patch.object(video_quota, "_now_ms", new=clock))
        stack.enter_context(patch.object(video_quota.settings, "ADMIN_EMAILS", admin_emails))
        stack.enter_context(patch.object(video_quota.settings, "VIDEO_QUOTA_HOURS", 4))
        stack.enter_context(patch.object(video_quota.settings, "VIDEO_QUOTA_HOURS_UNVERIFIED", 2))
        stack.enter_context(patch.object(video_quota.settings, "VIDEO_QUOTA_WINDOW_HOURS", 24))
        stack.enter_context(patch.object(video_quota.settings, "MAX_QUEUED_PER_USER", max_queued))
        stack.enter_context(patch.object(video_processor, "process_video_background", new=process))
        yield clock, process


async def make_user(db, uid="u1", email="u1@example.com", verified=True):
    user = {"id": uid, "email": email, "display_name": uid, "email_verified": verified,
            "created_at": T0, "password_hash": "x"}
    await db.users.insert_one(user)
    return user


async def queue_video(db, vid, user_id, duration=None, queued_at=None):
    await db.videos.insert_one({
        "id": vid, "youtube_id": "yt" + vid, "title": vid, "duration_seconds": 0.0, "categories": ["אחר"],
        "segments": [], "status": "queued", "failure_reason": None, "processed_at": None,
        "created_at": queued_at or T0, "last_retry_at": None, "quota_user_id": user_id,
        "queued_at": queued_at or T0, "known_duration_seconds": duration})


async def used(db, uid="u1"):
    doc = await db.video_quota.find_one({"_id": uid})
    return doc["used_seconds"] if doc else 0


async def status_of(db, vid):
    return (await db.videos.find_one({"id": vid}))["status"]


# ---------------------------------------------------------------------------
# Reserve, window, refund
# ---------------------------------------------------------------------------

class TestReserveAndWindow(unittest.TestCase):
    def test_first_charge_starts_the_window_and_counts(self):
        async def go():
            db = FakeDB()
            with env():
                ws = await video_quota.reserve(db, "u1", HOUR, 4 * HOUR)
                self.assertEqual(ws, T0)
                self.assertEqual(await used(db), HOUR)
                ws2 = await video_quota.reserve(db, "u1", 2 * HOUR, 4 * HOUR)
                self.assertEqual(ws2, T0)  # same window
                self.assertEqual(await used(db), 3 * HOUR)
        run(go())

    def test_insufficient_quota_is_429_with_fields(self):
        async def go():
            db = FakeDB()
            with env():
                user = await make_user(db)
                await video_quota.reserve(db, "u1", 3 * HOUR, 4 * HOUR)
                with self.assertRaises(HTTPException) as ctx:
                    await video_queue.precheck_new_processing(db, user, 2 * HOUR)
            self.assertEqual(ctx.exception.status_code, 429)
            self.assertEqual(ctx.exception.detail, {
                "message": "אין מספיק מכסה: הסרטון באורך 2 שעות, ונותרו לך שעה אחת. המכסה תתאפס מחר בשעה 12:00. " + CONTACT,
                "remaining_seconds": HOUR,
                "resets_at": "2026-11-23T10:00:00Z",
            })
        run(go())

    def test_longer_than_the_whole_quota_is_422(self):
        async def go():
            db = FakeDB()
            with env():
                user = await make_user(db)
                with self.assertRaises(HTTPException) as ctx:
                    await video_queue.precheck_new_processing(db, user, 4 * HOUR + 1)
            self.assertEqual(ctx.exception.status_code, 422)
            self.assertEqual(ctx.exception.detail, {"message": "הסרטון ארוך מ-4 שעות ולכן אי אפשר לעבד אותו. " + CONTACT})
            self.assertEqual(await db.video_quota.count_documents({}), 0)  # nothing created
        run(go())

    def test_window_resets_24_hours_after_it_started(self):
        async def go():
            db = FakeDB()
            clock = Clock()
            with env(clock):
                user = await make_user(db)
                await video_quota.reserve(db, "u1", 4 * HOUR, 4 * HOUR)
                self.assertIsNone(await video_quota.reserve(db, "u1", 60, 4 * HOUR))  # used up
                clock.now = T0 + timedelta(hours=23, minutes=59)
                self.assertIsNone(await video_quota.reserve(db, "u1", 60, 4 * HOUR))
                clock.now = T0 + timedelta(hours=24)
                status = await video_quota.quota_status(db, user)
                self.assertEqual((status["used_seconds"], status["window_resets_at"]), (0, None))
                ws = await video_quota.reserve(db, "u1", HOUR, 4 * HOUR)  # a new window starts now
                self.assertEqual(ws, clock.now)
                self.assertEqual(await used(db), HOUR)
        run(go())

    def test_refund_only_while_the_same_window_is_current(self):
        async def go():
            db = FakeDB()
            clock = Clock()
            with env(clock):
                ws = await video_quota.reserve(db, "u1", 2 * HOUR, 4 * HOUR)
                await video_quota.refund(db, "u1", 2 * HOUR, ws)
                self.assertEqual(await used(db), 0)
                ws = await video_quota.reserve(db, "u1", 2 * HOUR, 4 * HOUR)
                clock.now = T0 + timedelta(hours=25)
                await video_quota.reserve(db, "u1", HOUR, 4 * HOUR)  # new window
                await video_quota.refund(db, "u1", 2 * HOUR, ws)    # old window: no refund
                self.assertEqual(await used(db), HOUR)
        run(go())

    def test_two_simultaneous_charges_cannot_exceed_the_quota(self):
        async def go():
            db = FakeDB()
            with env():
                results = await asyncio.gather(*[video_quota.reserve(db, "u1", HOUR, 4 * HOUR) for _ in range(7)])
            self.assertEqual(sum(r is not None for r in results), 4)
            self.assertEqual(await used(db), 4 * HOUR)
        run(go())

    def test_admin_exempt_and_unverified_smaller_quota(self):
        with env():
            self.assertIsNone(video_quota.limit_seconds_for(
                {"id": "a", "email": ADMIN, "email_verified": True}))
            # A listed but unverified address is not an admin.
            self.assertEqual(video_quota.limit_seconds_for(
                {"id": "a", "email": ADMIN, "email_verified": False}), 2 * HOUR)
            self.assertEqual(video_quota.limit_seconds_for(
                {"id": "u", "email": "u@example.com", "email_verified": True}), 4 * HOUR)

    def test_hebrew_texts(self):
        f = video_quota.format_duration_he
        self.assertEqual(f(HOUR), "שעה אחת")
        self.assertEqual(f(2 * HOUR + 30 * 60), "2 שעות ו-30 דקות")
        self.assertEqual(f(45 * 60), "45 דקות")
        self.assertEqual(f(60), "דקה אחת")
        self.assertEqual(f(HOUR + 60), "שעה אחת ודקה אחת")
        self.assertEqual(f(30), "פחות מדקה")
        self.assertEqual(video_quota.format_reset_he(T0 + timedelta(hours=3, minutes=30), T0), "בשעה 15:30")
        self.assertEqual(video_quota.format_reset_he(T0 + timedelta(hours=14), T0), "מחר בשעה 02:00")
        self.assertEqual(video_quota.too_long_message(2 * HOUR), "הסרטון ארוך מ-2 שעות ולכן אי אפשר לעבד אותו. " + CONTACT)

    def test_contact_line_comes_from_one_setting_and_only_on_quota_and_queue_messages(self):
        async def go():
            db = FakeDB()
            with env(max_queued=1), patch.object(video_quota.settings, "CONTACT_EMAIL", "help@example.org"):
                line = "אם יש צורך, ניתן לפנות אלינו במייל: help@example.org"
                self.assertEqual(video_quota.contact_line(), line)
                user = await make_user(db)
                messages = [video_quota.too_long_message(4 * HOUR),
                            video_quota.insufficient_message(HOUR, 60, T0 + timedelta(hours=1), T0)]
                await queue_video(db, "v1", "u1")
                messages.append(await video_queue.queue_full_message(db, "u1"))
                # The stored failure_message of a quota failure.
                await video_quota.reserve(db, "u1", 4 * HOUR - 60, 4 * HOUR)
                await queue_video(db, "v2", "u1", duration=HOUR, queued_at=T0 + timedelta(seconds=1))
                await db.videos.delete_one({"id": "v1"})
                await video_queue.start_next_for_user(db, "u1")
                v2 = await db.videos.find_one({"id": "v2"})
                self.assertEqual(v2["failure_reason"], "quota_exceeded")
                messages.append(v2["failure_message"])
                for message in messages:
                    self.assertTrue(message.endswith(" " + line), message)
                    self.assertEqual(message.count("help@example.org"), 1)
                # Not about quota or queue: no contact line.
                with self.assertRaises(HTTPException) as ctx:
                    await video_queue.precheck_new_processing(db, user, None, live=True)
                self.assertNotIn("help@example.org", ctx.exception.detail["message"])
                self.assertNotIn("help@example.org", video_queue.CANCELLED_MESSAGE)
        run(go())


# ---------------------------------------------------------------------------
# Queue and slots
# ---------------------------------------------------------------------------

class TestQueue(unittest.TestCase):
    def test_third_video_is_queued_and_starts_when_one_finishes(self):
        async def go():
            db = FakeDB()
            with env() as (_clock, process):
                await make_user(db)
                for i, vid in enumerate(("v1", "v2", "v3", "v4")):
                    await queue_video(db, vid, "u1", duration=600, queued_at=T0 + timedelta(seconds=i))
                    await video_queue.start_next_for_user(db, "u1")
                self.assertEqual([await status_of(db, v) for v in ("v1", "v2", "v3", "v4")],
                                 ["processing", "processing", "queued", "queued"])
                self.assertEqual(process.call_count, 2)  # only the two that started
                self.assertEqual(await used(db), 1200)  # reserved when they started, not when queued

                # v1 succeeds -> the oldest queued (v3) starts.
                await db.videos.update_one({"id": "v1"}, {"$set": {"status": "ready"}})
                await video_queue.finish(db, "v1")
                self.assertEqual(await status_of(db, "v3"), "processing")
                self.assertEqual(await used(db), 1800)

                # v2 fails -> refund, and v4 starts.
                await db.videos.update_one({"id": "v2"}, {"$set": {"status": "questions_failed"}})
                await video_queue.finish(db, "v2")
                self.assertEqual(await status_of(db, "v4"), "processing")
                self.assertEqual(await used(db), 1800)  # -600 refund, +600 for v4
                self.assertEqual((await db.video_slots.find_one({"_id": "u1"}))["active"], 2)
                await asyncio.sleep(0)
        run(go())

    def test_finish_twice_never_double_refunds_or_double_releases(self):
        async def go():
            db = FakeDB()
            with env():
                await make_user(db)
                await queue_video(db, "v1", "u1", duration=600)
                await video_queue.start_next_for_user(db, "u1")
                await db.videos.update_one({"id": "v1"}, {"$set": {"status": "questions_failed"}})
                await video_queue.finish(db, "v1")
                await video_queue.finish(db, "v1")
                self.assertEqual(await used(db), 0)
                self.assertEqual((await db.video_slots.find_one({"_id": "u1"}))["active"], 0)
        run(go())

    def test_queued_video_fails_with_quota_message_if_not_enough_when_it_starts(self):
        async def go():
            db = FakeDB()
            with env() as (_clock, process):
                await make_user(db)
                await video_quota.reserve(db, "u1", 3 * HOUR + 30 * 60, 4 * HOUR)
                await queue_video(db, "v1", "u1", duration=HOUR)
                await video_queue.start_next_for_user(db, "u1")
                v = await db.videos.find_one({"id": "v1"})
                self.assertEqual((v["status"], v["failure_reason"]), ("questions_failed", "quota_exceeded"))
                self.assertIn("ונותרו לך 30 דקות", v["failure_message"])
                process.assert_not_called()
                self.assertEqual((await db.video_slots.find_one({"_id": "u1"}))["active"], 0)
        run(go())

    def test_max_queued_per_user(self):
        async def go():
            db = FakeDB()
            with env(max_queued=2):
                user = await make_user(db)
                await queue_video(db, "v1", "u1")
                await queue_video(db, "v2", "u1")
                with self.assertRaises(HTTPException) as ctx:
                    await video_queue.precheck_new_processing(db, user, None)
            self.assertEqual(ctx.exception.status_code, 429)
            self.assertIn("2 סרטונים שממתינים בתור", ctx.exception.detail["message"])
        run(go())

    def test_restart_resumes_queued_videos(self):
        async def go():
            db = FakeDB()
            with env() as (_clock, process):
                await make_user(db, "u1")
                await make_user(db, "u2", "u2@example.com")
                for i, vid in enumerate(("a1", "a2", "a3")):
                    await queue_video(db, vid, "u1", duration=60, queued_at=T0 + timedelta(seconds=i))
                await queue_video(db, "b1", "u2", duration=60)
                await video_queue.resume_all(db)
                self.assertEqual([await status_of(db, v) for v in ("a1", "a2", "a3", "b1")],
                                 ["processing", "processing", "queued", "processing"])
                self.assertEqual(process.call_count, 3)
                await asyncio.sleep(0)
        run(go())

    def test_stuck_recovery_refunds_frees_the_slot_and_starts_the_next(self):
        from server.app.services import video_lookup

        async def go():
            db = FakeDB()
            clock = Clock()
            with env(clock) as (_c, process):
                await make_user(db)
                await queue_video(db, "v1", "u1", duration=HOUR)
                await video_queue.start_next_for_user(db, "u1")
                await queue_video(db, "v2", "u1", duration=60, queued_at=T0 + timedelta(seconds=1))
                await queue_video(db, "v3", "u1", duration=60, queued_at=T0 + timedelta(seconds=2))
                await video_queue.start_next_for_user(db, "u1")  # v2 starts, v3 waits
                self.assertEqual(await used(db), HOUR + 60)
                # v1 and v2 stay 'processing' (their task died); 20 minutes later:
                clock.now = T0 + timedelta(minutes=20)
                with patch.object(video_lookup, "datetime") as dt:
                    dt.now = lambda tz=None: clock.now
                    await video_lookup.recover_stuck_videos(db)
                v1 = await db.videos.find_one({"id": "v1"})
                self.assertEqual((v1["status"], v1["failure_reason"]), ("questions_failed", "gemini_unavailable"))
                self.assertEqual(await status_of(db, "v3"), "processing")  # started in a freed slot
                self.assertEqual(await status_of(db, "v2"), "questions_failed")
                # v1 (3600) and v2 (60) refunded, v3 charged 60 when it started.
                self.assertEqual(await used(db), 60)
                self.assertEqual((await db.video_slots.find_one({"_id": "u1"}))["active"], 1)
        run(go())


# ---------------------------------------------------------------------------
# Endpoints: add, retry, quota, account deletion
# ---------------------------------------------------------------------------

def _client(router_module, user):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from server.app.services.auth_service import get_current_user

    app = FastAPI()

    async def _current_user():
        return user

    app.dependency_overrides[get_current_user] = _current_user
    app.include_router(router_module.router)
    return TestClient(app)


@contextmanager
def add_env(db, details=None, **kw):
    import server.app.routers.content as content_module
    with env(**kw) as ctx, \
            patch.object(content_module, "get_db", return_value=db), \
            patch.object(content_module, "fetch_video_details", new=AsyncMock(return_value=details)), \
            patch.object(content_module, "fetch_video_metadata", new=AsyncMock(return_value={"title": "T"})):
        yield content_module, ctx


class TestAddEndpoint(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.user = run(make_user(self.db))

    def _add(self, yt, details=None, user=None, **kw):
        with add_env(self.db, details, **kw) as (content_module, (_c, process)):
            r = _client(content_module, user or self.user).post("/api/content", json={"url_or_id": yt})
        return r, process

    def test_api_duration_known_charged_when_it_starts(self):
        r, process = self._add("dQw4w9WgXcQ", {"duration_seconds": 1800, "live": False})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["video"]["status"], "processing")
        self.assertEqual(run(used(self.db)), 1800)
        v = run(self.db.videos.find_one({"youtube_id": "dQw4w9WgXcQ"}))
        self.assertEqual((v["quota_user_id"], v["reserved_seconds"], v["known_duration_seconds"]), ("u1", 1800, 1800))
        process.assert_called_once()

    def test_live_and_upcoming_streams_are_blocked_before_anything_is_created(self):
        r, process = self._add("dQw4w9WgXcQ", {"duration_seconds": None, "live": True})
        self.assertEqual((r.status_code, r.json()), (422, {"detail": {"message": "אי אפשר לעבד שידור חי או שידור מתוכנן"}}))
        self.assertEqual(run(self.db.videos.count_documents({})), 0)
        process.assert_not_called()

    def test_too_long_and_insufficient_rejected_without_creating_anything(self):
        r, _ = self._add("dQw4w9WgXcQ", {"duration_seconds": 5 * HOUR, "live": False})
        self.assertEqual(r.status_code, 422)
        self._add("aaaaaaaaaaa", {"duration_seconds": 3 * HOUR, "live": False})
        r, _ = self._add("bbbbbbbbbbb", {"duration_seconds": 2 * HOUR, "live": False})
        self.assertEqual(r.status_code, 429)
        self.assertEqual((r.json()["detail"]["remaining_seconds"], r.json()["detail"]["resets_at"]),
                         (HOUR, "2026-11-23T10:00:00Z"))
        self.assertEqual(run(self.db.videos.count_documents({"youtube_id": "bbbbbbbbbbb"})), 0)

    def test_existing_library_video_costs_nothing(self):
        self._add("dQw4w9WgXcQ", {"duration_seconds": 1800, "live": False})
        other = run(make_user(self.db, "u2", "u2@example.com"))
        r, process = self._add("dQw4w9WgXcQ", {"duration_seconds": 1800, "live": False}, user=other)
        self.assertEqual((r.status_code, r.json()["already_exists"]), (201, True))
        self.assertEqual(run(used(self.db, "u2")), 0)
        process.assert_not_called()

    def test_admin_is_not_charged(self):
        admin = run(make_user(self.db, "adm", ADMIN))
        r, process = self._add("dQw4w9WgXcQ", {"duration_seconds": 10 * HOUR, "live": False}, user=admin)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(run(self.db.video_quota.count_documents({})), 0)
        process.assert_called_once()

    def test_third_add_is_queued_and_max_queued_rejects(self):
        for yt in ("aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"):
            r, _ = self._add(yt, {"duration_seconds": 60, "live": False}, max_queued=1)
        self.assertEqual(r.json()["video"]["status"], "queued")
        r, _ = self._add("ddddddddddd", {"duration_seconds": 60, "live": False}, max_queued=1)
        self.assertEqual(r.status_code, 429)
        self.assertIn("שממתינים בתור", r.json()["detail"]["message"])

    def test_no_key_fallback_creates_the_video_without_a_charge(self):
        r, process = self._add("dQw4w9WgXcQ", None)
        self.assertEqual((r.status_code, r.json()["video"]["status"]), (201, "processing"))
        self.assertEqual(run(used(self.db)), 0)  # charged later, from the transcript
        self.assertIsNone(run(self.db.videos.find_one({}))["known_duration_seconds"])
        process.assert_called_once()


class TestRetryEndpoint(unittest.TestCase):
    def test_retry_charges_the_retrying_user(self):
        import server.app.routers.videos as videos_module
        db = FakeDB()
        run(make_user(db, "first"))
        retrier = run(make_user(db, "second", "second@example.com"))
        run(queue_video(db, "v1", "first", duration=1200))
        run(db.videos.update_one({"id": "v1"}, {"$set": {
            "status": "questions_failed", "reserved_seconds": 1200, "quota_refunded": True,
            "window_started_at": T0, "last_retry_at": None}}))
        with env(), patch.object(videos_module, "get_db", return_value=db), \
                patch.object(videos_module, "recover_stuck_videos", new=AsyncMock()):
            r = _client(videos_module, retrier).post("/api/videos/v1/retry")
        self.assertEqual((r.status_code, r.json()["status"]), (200, "processing"))
        v = run(db.videos.find_one({"id": "v1"}))
        self.assertEqual((v["quota_user_id"], v["reserved_seconds"]), ("second", 1200))
        self.assertEqual(run(used(db, "second")), 1200)
        self.assertEqual(run(used(db, "first")), 0)


class TestQuotaEndpointAndDeletion(unittest.TestCase):
    def test_quota_endpoint_values(self):
        import server.app.routers.users as users_module
        db = FakeDB()
        user = run(make_user(db))
        with env(), patch.object(users_module, "get_db", return_value=db):
            client = _client(users_module, user)
            self.assertEqual(client.get("/api/users/me/quota").json(), {
                "limit_seconds": 4 * HOUR, "used_seconds": 0, "remaining_seconds": 4 * HOUR,
                "window_resets_at": None, "exempt": False})
            run(video_quota.reserve(db, "u1", 90 * 60, 4 * HOUR))
            self.assertEqual(client.get("/api/users/me/quota").json(), {
                "limit_seconds": 4 * HOUR, "used_seconds": 5400, "remaining_seconds": 9000,
                "window_resets_at": "2026-11-23T10:00:00Z", "exempt": False})
            admin = run(make_user(db, "adm", ADMIN))
            self.assertIs(_client(users_module, admin).get("/api/users/me/quota").json()["exempt"], True)

    def test_account_deletion_cleans_up(self):
        import server.app.routers.users as users_module
        db = FakeDB()
        user = run(make_user(db))
        run(db.video_quota.insert_one({"_id": "u1", "window_started_at": T0, "used_seconds": 60}))
        run(db.video_slots.insert_one({"_id": "u1", "active": 1}))
        run(queue_video(db, "v1", "u1"))
        with env(), patch.object(users_module, "get_db", return_value=db), \
                patch.object(users_module, "send_email_best_effort", new=AsyncMock(return_value=True)):
            r = _client(users_module, user).delete("/api/users/me")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(run(db.video_quota.count_documents({})), 0)
        self.assertEqual(run(db.video_slots.count_documents({})), 0)
        v = run(db.videos.find_one({"id": "v1"}))
        self.assertEqual((v["status"], v["failure_reason"]), ("questions_failed", "queue_cancelled"))


# ---------------------------------------------------------------------------
# Processing stage (duration only known from the transcript)
# ---------------------------------------------------------------------------

@contextmanager
def processor_env(db, source, duration, gemini=None):
    entries = [{"text": "t", "start": 0.0, "duration": duration}]
    gemini = gemini or MagicMock(return_value=({"segments": [{"title": "s", "questions": []}],
                                                "categories": ["אחר"]}, None))
    with patch.object(video_processor, "get_db", return_value=db), \
            patch.object(video_processor, "fetch_video_metadata", new=AsyncMock(return_value={"title": "T"})), \
            patch.object(video_processor, "fetch_transcript_with_source", new=MagicMock(return_value=(entries, duration, source))), \
            patch.object(video_processor, "segment_transcript", new=MagicMock(return_value=[
                {"index": 0, "start_seconds": 0, "end_seconds": duration, "text": "t"}])), \
            patch.object(video_processor, "format_segments_for_gemini", new=MagicMock(return_value="x")), \
            patch.object(video_processor, "call_gemini_api", new=gemini):
        yield gemini


class TestProcessingStage(unittest.TestCase):
    def _start(self, db, used_before=0):
        run(make_user(db))
        if used_before:
            run(video_quota.reserve(db, "u1", used_before, 4 * HOUR))
        run(queue_video(db, "v1", "u1", duration=None))
        run(db.videos.update_one({"id": "v1"}, {"$set": {"status": "processing", "slot_held": True}}))
        run(db.video_slots.insert_one({"_id": "u1", "active": 1}))

    def test_youtube_transcript_path_reserves_before_any_gemini_call(self):
        db = FakeDB()
        seen = {}

        def gemini(**_kw):
            seen["reserved"] = asyncio.run(db.videos.find_one({"id": "v1"})).get("reserved_seconds")
            return {"segments": [{"title": "s", "questions": []}], "categories": ["אחר"]}, None

        with env():
            self._start(db)
            with processor_env(db, TRANSCRIPT_SOURCE_YOUTUBE, 1500.4, MagicMock(side_effect=gemini)):
                run(_real_process("v1"))
        self.assertEqual(seen["reserved"], 1501)  # charged before the question-generation call
        self.assertEqual(run(status_of(db, "v1")), "ready")
        self.assertEqual(run(used(db)), 1501)

    def test_youtube_path_without_enough_quota_never_calls_gemini(self):
        db = FakeDB()
        with env():
            self._start(db, used_before=4 * HOUR - 600)
            with processor_env(db, TRANSCRIPT_SOURCE_YOUTUBE, 1200) as gemini:
                run(_real_process("v1"))
        v = run(db.videos.find_one({"id": "v1"}))
        self.assertEqual((v["status"], v["failure_reason"]), ("questions_failed", "quota_exceeded"))
        self.assertIn("אין מספיק מכסה: הסרטון באורך 20 דקות, ונותרו לך 10 דקות.", v["failure_message"])
        gemini.assert_not_called()
        self.assertEqual(run(db.video_slots.find_one({"_id": "u1"}))["active"], 0)

    def test_gemini_fallback_charges_after_transcription_and_can_fail_on_quota(self):
        db = FakeDB()
        with env():
            self._start(db, used_before=4 * HOUR - 600)
            with processor_env(db, TRANSCRIPT_SOURCE_GEMINI, 1200) as gemini, \
                    self.assertLogs(video_processor.logger, level="INFO") as logs:
                run(_real_process("v1"))
        v = run(db.videos.find_one({"id": "v1"}))
        self.assertEqual((v["status"], v["failure_reason"]), ("questions_failed", "quota_exceeded"))
        gemini.assert_not_called()  # no question generation after the quota failure
        self.assertTrue(any("path=gemini_fallback" in line for line in logs.output))

    def test_gemini_fallback_charges_the_transcript_duration(self):
        db = FakeDB()
        with env():
            self._start(db)
            with processor_env(db, TRANSCRIPT_SOURCE_GEMINI, 900):
                run(_real_process("v1"))
        self.assertEqual((run(status_of(db, "v1")), run(used(db))), ("ready", 900))

    def test_processing_failure_refunds(self):
        db = FakeDB()
        with env():
            self._start(db)
            failing = MagicMock(return_value=(None, "gemini_unavailable"))
            with processor_env(db, TRANSCRIPT_SOURCE_YOUTUBE, 900, failing):
                run(_real_process("v1"))
        self.assertEqual((run(status_of(db, "v1")), run(used(db))), ("questions_failed", 0))


# The real processor function (the env() patch replaces it for the queue tests).
_REAL_PROCESS = video_processor.process_video_background


def _real_process(video_id):
    return _REAL_PROCESS(video_id, "yt" + video_id)


# ---------------------------------------------------------------------------
# YouTube Data API lookup
# ---------------------------------------------------------------------------

class _FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code, self._payload = status_code, payload

    def json(self):
        return self._payload


class _FakeAsyncClient:
    calls = []
    response = None

    def __init__(self, *a, **kw):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def get(self, url, params=None, headers=None):
        _FakeAsyncClient.calls.append((url, params, headers))
        if isinstance(_FakeAsyncClient.response, Exception):
            raise _FakeAsyncClient.response
        return _FakeAsyncClient.response


class TestYouTubeDataApi(unittest.TestCase):
    def _details(self, response, key="secret-key"):
        _FakeAsyncClient.calls, _FakeAsyncClient.response = [], response
        with patch.object(youtube_service.httpx, "AsyncClient", _FakeAsyncClient), \
                patch("server.app.config.settings.YOUTUBE_API_KEY", key):
            return run(youtube_service.fetch_video_details("dQw4w9WgXcQ"))

    def test_duration_and_live_status(self):
        item = {"snippet": {"liveBroadcastContent": "none"}, "contentDetails": {"duration": "PT1H2M3S"}}
        self.assertEqual(self._details(_FakeResponse(200, {"items": [item]})), {"duration_seconds": 3723, "live": False})
        url, params, headers = _FakeAsyncClient.calls[0]
        self.assertEqual(headers, {"X-Goog-Api-Key": "secret-key"})
        self.assertNotIn("secret-key", url + str(params))  # never in the (logged) URL
        for state in ("live", "upcoming"):
            live = {"snippet": {"liveBroadcastContent": state}, "contentDetails": {"duration": "P0D"}}
            self.assertEqual(self._details(_FakeResponse(200, {"items": [live]})), {"duration_seconds": None, "live": True})

    def test_unknown_when_no_key_or_any_failure(self):
        self.assertIsNone(self._details(_FakeResponse(200, {"items": []}), key=""))
        self.assertEqual(_FakeAsyncClient.calls, [])  # no key: no request at all
        with self.assertLogs(youtube_service.logger, level="WARNING") as logs:
            self.assertIsNone(self._details(_FakeResponse(403, {"error": {"message": "quota secret-key"}})))
            self.assertIsNone(self._details(TimeoutError("boom secret-key")))
        self.assertNotIn("secret-key", "\n".join(logs.output))
        self.assertIsNone(self._details(_FakeResponse(200, {"items": []})))  # not found

    def test_iso_durations(self):
        p = youtube_service.parse_iso8601_duration
        self.assertEqual((p("PT45S"), p("PT10M"), p("P1DT1S"), p("P0D"), p("bad")), (45, 600, 86401, 0, None))


# ---------------------------------------------------------------------------
# Who sees the personal failure_message
# ---------------------------------------------------------------------------

PERSONAL = "אין מספיק מכסה: הסרטון באורך 20 דקות, ונותרו לך 10 דקות. המכסה תתאפס בשעה 15:30. " + CONTACT
GENERAL = "העיבוד נכשל בשל מגבלות מכסה. אפשר לנסות שוב. " + CONTACT
PRIVATE_FIELDS = ("quota_user_id", "reserved_seconds", "window_started_at", "slot_held",
                  "known_duration_seconds", "quota_refunded", "queued_at", "processing_started_at")


class TestFailureMessageVisibility(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.payer = run(make_user(self.db, "payer", "payer@example.com"))
        self.other = run(make_user(self.db, "other", "other@example.com"))
        self.admin = run(make_user(self.db, "adm", ADMIN))
        run(queue_video(self.db, "v1", "payer", duration=1200))
        run(self.db.videos.update_one({"id": "v1"}, {"$set": {
            "status": "questions_failed", "failure_reason": "quota_exceeded", "failure_message": PERSONAL,
            "reserved_seconds": 1200, "window_started_at": T0, "slot_held": False, "quota_refunded": True,
            "processing_started_at": T0}}))
        for uid in ("payer", "other", "adm"):
            run(self.db.content.insert_one({"id": f"c-{uid}", "user_id": uid, "video_id": "v1", "created_at": T0}))

    def _get(self, user, path):
        import server.app.routers.content as content_module
        import server.app.routers.videos as videos_module
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from server.app.services.auth_service import get_current_user, get_optional_current_user

        app = FastAPI()

        async def _current():
            return user

        app.dependency_overrides[get_current_user] = _current
        app.dependency_overrides[get_optional_current_user] = _current
        app.include_router(content_module.router)
        app.include_router(videos_module.router)
        with env(), patch.object(content_module, "get_db", return_value=self.db), \
                patch.object(videos_module, "get_db", return_value=self.db):
            return TestClient(app).get(path)

    def _messages(self, user):
        # Guests can only use the public library endpoints (the others require sign-in).
        library = next(e for e in self._get(user, "/api/content?scope=all").json() if e["video_id"] == "v1")
        lib_item = self._get(user, "/api/content/lib-v1").json()
        out = [library["video"]["failure_message"], lib_item["video"]["failure_message"]]
        if user:
            out.append(self._get(user, "/api/videos/v1").json()["failure_message"])
            mine = self._get(user, "/api/content?scope=mine").json()
            out.append(next(e for e in mine if e["video_id"] == "v1")["video"]["failure_message"])
            out.append(self._get(user, f"/api/content/c-{user['id']}").json()["video"]["failure_message"])
        return out

    def test_charged_user_sees_the_personal_message_everywhere(self):
        self.assertEqual(set(self._messages(self.payer)), {PERSONAL})

    def test_other_user_and_guest_see_the_general_message(self):
        self.assertEqual(set(self._messages(self.other)), {GENERAL})
        self.assertEqual(set(self._messages(None)), {GENERAL})  # guest on the public library

    def test_admin_sees_general_unless_it_is_their_own_attempt(self):
        self.assertEqual(set(self._messages(self.admin)), {GENERAL})
        run(self.db.videos.update_one({"id": "v1"}, {"$set": {"quota_user_id": "adm"}}))
        self.assertEqual(set(self._messages(self.admin)), {PERSONAL})
        self.assertEqual(set(self._messages(self.payer)), {GENERAL})  # no longer theirs

    def test_quota_bookkeeping_never_in_any_response(self):
        for user in (self.payer, self.other, self.admin, None):
            paths = ["/api/content?scope=all", "/api/content/lib-v1"]
            if user:
                paths += ["/api/videos/v1", "/api/content?scope=mine", f"/api/content/c-{user['id']}"]
            for path in paths:
                body = self._get(user, path).text
                for field in PRIVATE_FIELDS:
                    self.assertNotIn(f'"{field}"', body, (path, field))
                self.assertNotIn('"payer"', body.replace('"user_id":"payer"', ""))  # payer's id not leaked

    def test_other_personal_failure_texts_are_hidden_too(self):
        from server.app.services.video_lookup import video_model_for
        doc = dict(run(self.db.videos.find_one({"id": "v1"})))
        too_long = dict(doc, failure_reason="video_too_long", failure_message=video_quota.too_long_message(2 * HOUR))
        self.assertEqual(video_model_for(too_long, "other").failure_message, GENERAL)
        self.assertEqual(video_model_for(too_long, "payer").failure_message, too_long["failure_message"])
        # "the account that added it was deleted" is about another user: no text for others.
        cancelled = dict(doc, failure_reason="queue_cancelled", failure_message=video_queue.CANCELLED_MESSAGE)
        self.assertIsNone(video_model_for(cancelled, "other").failure_message)
        # Non-quota failures carry no failure_message at all.
        plain = dict(doc, failure_reason="gemini_unavailable", failure_message=None)
        self.assertIsNone(video_model_for(plain, "other").failure_message)

    def test_retry_by_another_user_moves_the_personal_message_to_them(self):
        import server.app.routers.videos as videos_module
        from server.app.services.video_lookup import video_model_for
        # 'other' has almost no quota left, so their retry fails with THEIR personal message.
        run(video_quota.reserve(self.db, "other", 4 * HOUR - 600, 4 * HOUR))
        run(self.db.videos.update_one({"id": "v1"}, {"$set": {"known_duration_seconds": None}}))
        with env(), patch.object(videos_module, "get_db", return_value=self.db), \
                patch.object(videos_module, "recover_stuck_videos", new=AsyncMock()):
            r = _client(videos_module, self.other).post("/api/videos/v1/retry")
        self.assertEqual(r.status_code, 200)
        doc = run(self.db.videos.find_one({"id": "v1"}))
        self.assertEqual(doc["quota_user_id"], "other")
        # The old personal message is gone; the payer of this attempt is now 'other'.
        self.assertNotEqual(video_model_for(doc, "payer").failure_message, PERSONAL)
        run(self.db.videos.update_one({"id": "v1"}, {"$set": {
            "status": "questions_failed", "failure_reason": "quota_exceeded", "failure_message": "personal-for-other"}}))
        doc = run(self.db.videos.find_one({"id": "v1"}))
        self.assertEqual(video_model_for(doc, "other").failure_message, "personal-for-other")
        self.assertEqual(video_model_for(doc, "payer").failure_message, GENERAL)


if __name__ == "__main__":
    unittest.main()
