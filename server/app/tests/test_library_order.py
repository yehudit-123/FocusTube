"""The main library (GET /api/content?scope=all) lists videos newest first, sorted before
the 200 limit so the newest videos are always included.

Run with:
    python.exe -m pytest server/app/tests/test_library_order.py -v
"""

import os
import sys
import unittest
from datetime import timedelta
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

import server.app.routers.content as content_module  # noqa: E402
from server.app.services.auth_service import get_optional_current_user  # noqa: E402
from server.app.tests.fake_mongo import FakeDB  # noqa: E402
from server.app.tests.test_video_quota import T0, _client, make_user, run  # noqa: E402


async def add_video(db, vid, minutes):
    await db.videos.insert_one({
        "id": vid, "youtube_id": f"{vid:x>11}"[:11], "title": vid, "duration_seconds": 60.0,
        "categories": ["אחר"], "segments": [], "status": "ready",
        "created_at": T0 + timedelta(minutes=minutes)})


class TestLibraryOrder(unittest.TestCase):
    def _library(self, db, user=None):
        with patch.object(content_module, "get_db", return_value=db):
            client = _client(content_module, user)
            client.app.dependency_overrides[get_optional_current_user] = lambda: user
            r = client.get("/api/content", params={"scope": "all"})
        self.assertEqual(r.status_code, 200)
        return [item["video_id"] for item in r.json()]

    def test_newest_first_whatever_the_insertion_order(self):
        db = FakeDB()
        for vid, minutes in (("b", 10), ("a", 0), ("c", 20)):
            run(add_video(db, vid, minutes))
        self.assertEqual(self._library(db), ["c", "b", "a"])  # guest
        user = run(make_user(db))
        self.assertEqual(self._library(db, user), ["c", "b", "a"])  # signed-in user

    def test_the_200_limit_keeps_the_newest_videos(self):
        db = FakeDB()
        for i in range(205):  # inserted oldest first, like the real collection
            run(add_video(db, f"v{i:03d}", i))
        ids = self._library(db)
        self.assertEqual(len(ids), 200)
        self.assertEqual((ids[0], ids[-1]), ("v204", "v005"))


if __name__ == "__main__":
    unittest.main()
