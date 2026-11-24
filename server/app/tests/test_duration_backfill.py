"""Tests for POST /api/admin/backfill-durations and the batched videos.list lookup.
YouTube is mocked; the database is the in-memory fake (fake_mongo.py).

Run with:
    python.exe -m pytest server/app/tests/test_duration_backfill.py -v
"""

import os
import sys
import unittest
from contextlib import contextmanager
from unittest.mock import AsyncMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

import server.app.routers.admin as admin_module  # noqa: E402
from server.app.services import youtube_service  # noqa: E402
from server.app.services.youtube_service import YouTubeLookupError  # noqa: E402
from server.app.tests.fake_mongo import FakeDB  # noqa: E402
from server.app.tests.test_video_quota import (  # noqa: E402
    ADMIN, T0, _client, _FakeAsyncClient, _FakeResponse, env, make_user, run)

KEY = "secret-key-value"


def yt(i):
    return f"vid{i:08d}"  # 11 characters, like a YouTube id


async def add_videos(db, count, source="transcript", start=0):
    for i in range(start, start + count):
        await db.videos.insert_one({
            "id": f"v{i}", "youtube_id": yt(i), "title": f"v{i}", "duration_seconds": 100.0,
            "duration_source": source, "status": "ready", "created_at": T0})


class FakeYouTube:
    """Stands in for fetch_durations_batch: returns 1000 + index for every id it knows."""

    def __init__(self, missing=(), fail_on_call=None):
        self.calls, self.missing, self.fail_on_call = [], set(missing), fail_on_call

    async def __call__(self, ids):
        self.calls.append(list(ids))
        if self.fail_on_call == len(self.calls):
            raise YouTubeLookupError("YouTube Data API returned HTTP 403.")
        return {i: 1000 + int(i[3:]) for i in ids if i not in self.missing}


class TestBackfillEndpoint(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.admin = run(make_user(self.db, "adm", ADMIN))

    @contextmanager
    def _api(self, youtube=None, key=KEY, user=None):
        youtube = youtube or FakeYouTube()
        with env(), patch.object(admin_module, "get_db", return_value=self.db), \
                patch.object(admin_module, "fetch_durations_batch", new=youtube), \
                patch.object(admin_module.settings, "YOUTUBE_API_KEY", key):
            yield _client(admin_module, user or self.admin), youtube

    def _run(self, params=None, **kw):
        with self._api(**kw) as (client, youtube):
            r = client.post("/api/admin/backfill-durations", params=params or {})
        return r, youtube

    def test_non_admin_gets_403_and_nothing_happens(self):
        run(add_videos(self.db, 3))
        user = run(make_user(self.db, "u1", "u1@example.com"))
        r, youtube = self._run(user=user)
        self.assertEqual(r.status_code, 403)
        self.assertEqual(youtube.calls, [])
        self.assertEqual(run(self.db.videos.count_documents({"duration_source": "youtube"})), 0)

    def test_dry_run_only_reports_counts(self):
        run(add_videos(self.db, 120))
        run(add_videos(self.db, 5, source="youtube", start=200))
        run(self.db.videos.insert_one({"id": "legacy", "youtube_id": yt(999), "title": "old",
                                       "duration_seconds": 0.0, "created_at": T0}))  # no marker
        r, youtube = self._run({"dry_run": "true", "limit": 100})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"dry_run": True, "pending": 121, "would_check": 100, "checked": 0,
                                    "updated": 0, "skipped": 0, "api_calls": 0, "error": None})
        self.assertEqual(youtube.calls, [])
        self.assertEqual(run(self.db.videos.count_documents({"duration_source": "youtube"})), 5)

    def test_batches_of_50_update_only_videos_that_need_it(self):
        run(add_videos(self.db, 120))
        run(add_videos(self.db, 3, source="youtube", start=500))
        r, youtube = self._run()
        body = r.json()
        self.assertEqual([len(c) for c in youtube.calls], [50, 50, 20])
        self.assertEqual((body["checked"], body["updated"], body["skipped"], body["api_calls"], body["remaining"]),
                         (120, 120, 0, 3, 0))
        self.assertIsNone(body["error"])
        v = run(self.db.videos.find_one({"id": "v7"}))
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (1007.0, "youtube"))
        # Videos that already had the real duration were never looked up or changed.
        self.assertNotIn(yt(500), [i for c in youtube.calls for i in c])
        self.assertEqual(run(self.db.videos.find_one({"id": "v500"}))["duration_seconds"], 100.0)

    def test_videos_youtube_does_not_return_are_skipped_and_checked_last_next_time(self):
        run(add_videos(self.db, 4))
        r, youtube = self._run(youtube=FakeYouTube(missing={yt(0), yt(2)}))
        body = r.json()
        self.assertEqual((body["checked"], body["updated"], body["skipped"], body["remaining"]), (4, 2, 2, 2))
        self.assertEqual(len(youtube.calls), 1)  # each video looked up once per run
        skipped = run(self.db.videos.find_one({"id": "v0"}))
        self.assertEqual((skipped["duration_seconds"], skipped["duration_source"]), (100.0, "transcript"))
        # A later run still picks the skipped ones up, after videos never looked up.
        run(add_videos(self.db, 1, start=10))
        r, youtube = self._run({"limit": 2}, youtube=FakeYouTube())
        self.assertEqual(youtube.calls, [[yt(10), yt(0)]])
        self.assertEqual(r.json()["updated"], 2)

    def test_limit_caps_the_videos_and_calls_per_run(self):
        run(add_videos(self.db, 120))
        r, youtube = self._run({"limit": 60})
        body = r.json()
        self.assertEqual([len(c) for c in youtube.calls], [50, 10])
        self.assertEqual((body["checked"], body["updated"], body["api_calls"], body["remaining"]), (60, 60, 2, 60))
        self.assertEqual(self._run({"limit": 0})[0].status_code, 422)
        self.assertEqual(self._run({"limit": 5001})[0].status_code, 422)

    def test_rerun_does_nothing(self):
        run(add_videos(self.db, 30))
        self._run()
        r, youtube = self._run()
        self.assertEqual(youtube.calls, [])
        self.assertEqual((r.json()["checked"], r.json()["updated"], r.json()["api_calls"]), (0, 0, 0))

    def test_missing_key_reports_an_error_without_calls(self):
        run(add_videos(self.db, 3))
        r, youtube = self._run(key="  ")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["error"], "YOUTUBE_API_KEY is not set on the server.")
        self.assertEqual((youtube.calls, r.json()["updated"]), ([], 0))

    def test_api_failure_stops_and_keeps_what_was_stored(self):
        run(add_videos(self.db, 120))
        with self.assertLogs(admin_module.logger, level="INFO") as logs:
            r, youtube = self._run(youtube=FakeYouTube(fail_on_call=2))
        body = r.json()
        self.assertEqual((body["checked"], body["updated"], body["api_calls"], body["remaining"]), (50, 50, 2, 70))
        self.assertEqual(body["error"], "YouTube Data API returned HTTP 403.")
        self.assertNotIn(KEY, r.text)
        self.assertFalse(any(KEY in line for line in logs.output))


class TestFetchDurationsBatch(unittest.TestCase):
    def _fetch(self, response, ids=("aaaaaaaaaaa", "bbbbbbbbbbb"), key=KEY):
        _FakeAsyncClient.calls, _FakeAsyncClient.response = [], response
        with patch.object(youtube_service.httpx, "AsyncClient", _FakeAsyncClient), \
                patch("server.app.config.settings.YOUTUBE_API_KEY", key):
            return run(youtube_service.fetch_durations_batch(list(ids)))

    def test_one_call_for_the_batch_with_the_key_in_a_header(self):
        result = self._fetch(_FakeResponse(200, {"items": [
            {"id": "aaaaaaaaaaa", "contentDetails": {"duration": "PT1H20M5S"}},
            {"id": "ccccccccccc", "contentDetails": {"duration": "P0D"}},  # live: no duration
        ]}))
        self.assertEqual(result, {"aaaaaaaaaaa": 4805})  # bbbbbbbbbbb not returned (private)
        (url, params, headers), = _FakeAsyncClient.calls
        self.assertEqual(params["id"], "aaaaaaaaaaa,bbbbbbbbbbb")
        self.assertEqual(headers, {"X-Goog-Api-Key": KEY})
        self.assertNotIn(KEY, url + str(params))

    def test_errors_never_contain_the_key(self):
        for response, expected in ((_FakeResponse(403, {}), "HTTP 403"),
                                   (TimeoutError(KEY), "TimeoutError")):
            with self.assertRaises(YouTubeLookupError) as ctx:
                self._fetch(response)
            self.assertIn(expected, ctx.exception.message)
            self.assertNotIn(KEY, ctx.exception.message)
        with self.assertRaises(YouTubeLookupError):
            self._fetch(_FakeResponse(200, {}), key="")
        with self.assertRaises(ValueError):
            self._fetch(_FakeResponse(200, {}), ids=[yt(i) for i in range(51)])


if __name__ == "__main__":
    unittest.main()
