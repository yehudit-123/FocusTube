"""Tests for the displayed video duration: the real one from the YouTube Data API when it
is known at add time, otherwise the transcript's (stored by the processor), and the
internal duration_source marker that is never sent to the client.

Run with:
    python.exe -m pytest server/app/tests/test_video_duration.py -v
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from server.app.services.transcript_service import TRANSCRIPT_SOURCE_YOUTUBE  # noqa: E402
from server.app.tests.fake_mongo import FakeDB  # noqa: E402
from server.app.tests.test_video_quota import (  # noqa: E402
    MagicMock, _client, _real_process, add_env, env, make_user, processor_env, queue_video, run, used)


class TestDurationAtAdd(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.user = run(make_user(self.db))

    def _add(self, details):
        with add_env(self.db, details) as (content_module, _ctx):
            client = _client(content_module, self.user)
            from server.app.services.auth_service import get_optional_current_user
            client.app.dependency_overrides[get_optional_current_user] = lambda: self.user
            r = client.post("/api/content", json={"url_or_id": "dQw4w9WgXcQ"})
            item = client.get(f"/api/content/{r.json()['id']}")
            library = client.get("/api/content", params={"scope": "all"})
        return r, item, library

    def test_known_duration_is_stored_and_shown_while_queued_or_processing(self):
        r, item, library = self._add({"duration_seconds": 4805, "live": False})
        self.assertEqual(r.status_code, 201)
        v = run(self.db.videos.find_one({"youtube_id": "dQw4w9WgXcQ"}))
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (4805.0, "youtube"))
        for video in (r.json()["video"], item.json()["video"], library.json()[0]["video"]):
            self.assertEqual(video["duration_seconds"], 4805.0)
            self.assertNotIn("duration_source", video)

    def test_unknown_duration_stays_zero_without_a_source(self):
        r, item, _ = self._add(None)
        v = run(self.db.videos.find_one({"youtube_id": "dQw4w9WgXcQ"}))
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (0.0, None))
        self.assertEqual(r.json()["video"]["duration_seconds"], 0.0)
        self.assertNotIn("duration_source", item.json()["video"])


class TestProcessorDuration(unittest.TestCase):
    def _process(self, source_before, transcript_duration=1700.0, gemini=None, known=None):
        db = FakeDB()
        with env():
            run(make_user(db))
            run(queue_video(db, "v1", "u1", duration=known))
            run(db.videos.update_one({"id": "v1"}, {"$set": {
                "status": "processing", "slot_held": True, "duration_source": source_before,
                "duration_seconds": float(known or 0)}}))
            run(db.video_slots.insert_one({"_id": "u1", "active": 1}))
            with processor_env(db, TRANSCRIPT_SOURCE_YOUTUBE, transcript_duration, gemini) as g:
                import server.app.services.video_processor as vp
                run(_real_process("v1"))
                segment_call = vp.segment_transcript.call_args
        return db, run(db.videos.find_one({"id": "v1"})), g, segment_call

    def test_known_youtube_duration_is_not_overwritten(self):
        db, v, gemini, segment_call = self._process("youtube", known=1800)
        self.assertEqual(v["status"], "ready")
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (1800.0, "youtube"))
        # Segmentation and Gemini still get the transcript's duration.
        self.assertEqual(segment_call.args[1], 1700.0)
        self.assertEqual(gemini.call_args.kwargs["total_duration_seconds"], 1700.0)

    def test_unknown_duration_is_filled_from_the_transcript(self):
        db, v, gemini, segment_call = self._process(None)
        self.assertEqual(v["status"], "ready")
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (1700.0, "transcript"))
        self.assertEqual(segment_call.args[1], 1700.0)
        self.assertEqual(run(used(db)), 1700)  # the quota is charged from the transcript, as before

    def test_question_failure_still_stores_the_transcript_duration_when_unknown(self):
        _db, v, _g, _s = self._process(None, gemini=MagicMock(return_value=(None, "gemini_unavailable")))
        self.assertEqual(v["status"], "questions_failed")
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (1700.0, "transcript"))

    def test_question_failure_keeps_a_known_duration(self):
        _db, v, _g, _s = self._process("youtube", known=1800,
                                       gemini=MagicMock(return_value=(None, "gemini_unavailable")))
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (1800.0, "youtube"))

    def test_old_transcript_duration_is_refreshed_on_reprocessing(self):
        _db, v, _g, _s = self._process("transcript", transcript_duration=1650.0)
        self.assertEqual((v["duration_seconds"], v["duration_source"]), (1650.0, "transcript"))


if __name__ == "__main__":
    unittest.main()
