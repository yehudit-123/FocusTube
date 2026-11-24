"""Tests for GET /api/content/library: one page of the main library, filtered, sorted and
counted in the database. GET /api/content stays as it was.

Run with:
    python.exe -m pytest server/app/tests/test_library_page.py -v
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
from server.app.tests.test_video_quota import ADMIN, CONTACT, T0, _client, env, make_user, run  # noqa: E402

async def add_video(db, vid, day, duration=60.0, title=None, categories=("אחר",), **extra):
    await db.videos.insert_one({
        "id": vid, "youtube_id": f"yt{vid:x>9}"[:11], "title": title or vid, "duration_seconds": duration,
        "categories": list(categories), "segments": [], "status": "ready",
        "created_at": T0 + timedelta(days=day), **extra})


async def sort_sample(db):
    # (id, day, duration). v4 and v8 share a day and a length: ties are ordered by id.
    # Unknown lengths are stored as 0 (failed, queued or processing videos).
    for vid, day, duration in (("v1", 1, 300.0), ("v2", 2, 60.0), ("v3", 3, 0.0), ("v4", 4, 300.0),
                               ("v5", 5, 0.0), ("v6", 6, 1200.0), ("v7", 7, 0.0), ("v8", 4, 300.0)):
        await add_video(db, vid, day, duration, status="questions_failed" if not duration else "ready")


EXPECTED = {
    "newest": ["v7", "v6", "v5", "v4", "v8", "v3", "v2", "v1"],
    "oldest": ["v1", "v2", "v3", "v8", "v4", "v5", "v6", "v7"],
    # Known lengths first (equal lengths newest first, then by id); unknown last, newest first.
    "shortest": ["v2", "v4", "v8", "v1", "v6", "v7", "v5", "v3"],
    "longest": ["v6", "v4", "v8", "v1", "v2", "v7", "v5", "v3"],
}


class LibraryTestCase(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()

    def get(self, path, user=None, **params):
        with env(), patch.object(content_module, "get_db", return_value=self.db):
            client = _client(content_module, user)
            client.app.dependency_overrides[get_optional_current_user] = lambda: user
            return client.get(path, params=params)

    def page(self, user=None, **params):
        r = self.get("/api/content/library", user, **params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def ids(self, body):
        return [item["video_id"] for item in body["items"]]


class TestPaging(LibraryTestCase):
    def test_pages_counts_and_a_page_past_the_end(self):
        for i in range(7):
            run(add_video(self.db, f"p{i}", i))
        first = self.page(page=1, page_size=3)
        self.assertEqual((first["total"], first["page"], first["page_size"]), (7, 1, 3))
        self.assertEqual(self.ids(first), ["p6", "p5", "p4"])
        self.assertEqual(self.ids(self.page(page=3, page_size=3)), ["p0"])
        past = self.page(page=4, page_size=3)
        self.assertEqual((past["items"], past["total"], past["page"]), ([], 7, 4))

    def test_defaults_and_limits(self):
        for i in range(35):
            run(add_video(self.db, f"d{i:02d}", i))
        body = self.page()
        self.assertEqual((body["page"], body["page_size"], len(body["items"]), body["total"]), (1, 30, 30, 35))
        self.assertEqual(len(self.page(page_size=50)["items"]), 35)
        for bad in ({"page": 0}, {"page_size": 0}, {"page_size": 51}, {"sort": "random"}, {"page": "x"}):
            self.assertEqual(self.get("/api/content/library", **bad).status_code, 422, bad)


class TestSorting(LibraryTestCase):
    def setUp(self):
        super().setUp()
        run(sort_sample(self.db))

    def test_all_four_sorts(self):
        for sort, expected in EXPECTED.items():
            self.assertEqual(self.ids(self.page(sort=sort, page_size=50)), expected, sort)

    def test_pages_join_into_the_full_order_for_every_size(self):
        # Covers the boundary between known and unknown lengths at every position.
        for sort, expected in EXPECTED.items():
            for size in range(1, 9):
                joined = []
                for page in range(1, 10):
                    joined += self.ids(self.page(sort=sort, page=page, page_size=size))
                self.assertEqual(joined, expected, f"{sort} size {size}")

    def test_order_is_stable_between_requests(self):
        for sort in EXPECTED:
            self.assertEqual(self.ids(self.page(sort=sort)), self.ids(self.page(sort=sort)))

    def test_total_is_the_same_in_every_sort(self):
        self.assertEqual({self.page(sort=s, page_size=2)["total"] for s in EXPECTED}, {8})


class TestFilters(LibraryTestCase):
    def test_search_and_category_run_in_the_query(self):
        run(add_video(self.db, "alg", 1, title="Linear Algebra basics", categories=["מתמטיקה"]))
        run(add_video(self.db, "bio", 2, title="Cells", categories=["מדעים"]))
        run(add_video(self.db, "cpp", 3, title="C++ (part 1)", categories=["מחשבים והייטק"]))
        self.assertEqual(self.ids(self.page(search="  ALGEBRA ")), ["alg"])           # case-insensitive, trimmed
        self.assertEqual(self.ids(self.page(search="מדע")), ["bio"])                 # part of a category
        self.assertEqual(self.ids(self.page(search="C++ (")), ["cpp"])               # regex characters are literal
        self.assertEqual(self.ids(self.page(search=".*")), [])
        self.assertEqual(self.ids(self.page(category="מתמטיקה")), ["alg"])           # exact category
        self.assertEqual(self.ids(self.page(category="מתמט")), [])
        self.assertEqual(self.page(category="הכל")["total"], 3)
        body = self.page(search="a", category="מדעים")                               # both together
        self.assertEqual((self.ids(body), body["total"]), ([], 0))

    def test_a_video_beyond_the_200_newest_is_found(self):
        for i in range(250):
            run(add_video(self.db, f"n{i:03d}", i, title=f"video {i:03d}"))
        run(add_video(self.db, "old", -1, title="The very oldest lecture", categories=["היסטוריה"]))
        self.assertEqual(self.page(page_size=50)["total"], 251)
        self.assertEqual(self.ids(self.page(search="oldest")), ["old"])
        self.assertEqual(self.ids(self.page(category="היסטוריה")), ["old"])
        last = self.page(page=6, page_size=50)  # 251 videos: page 6 holds only the oldest one
        self.assertEqual(self.ids(last), ["old"])
        # The longest/shortest sorts see every video too.
        run(self.db.videos.update_one({"id": "old"}, {"$set": {"duration_seconds": 99999.0}}))
        self.assertEqual(self.ids(self.page(sort="longest", page_size=1)), ["old"])


class TestViewers(LibraryTestCase):
    def test_guest_access_and_lib_ids(self):
        run(add_video(self.db, "g1", 1))
        user = run(make_user(self.db))
        run(self.db.content.insert_one({"id": "c-mine", "user_id": "u1", "video_id": "g1", "created_at": T0}))
        guest = self.page()
        self.assertEqual((guest["items"][0]["id"], guest["items"][0]["user_id"]), ("lib-g1", None))
        mine = self.page(user)
        self.assertEqual((mine["items"][0]["id"], mine["items"][0]["user_id"]), ("c-mine", "u1"))

    def test_admin_fields_only_for_admins_and_only_for_the_page(self):
        admin = run(make_user(self.db, "adm", ADMIN))
        user = run(make_user(self.db, "u1", "u1@example.com"))
        for i in range(5):
            run(make_user(self.db, f"adder{i}", f"adder{i}@example.com"))
            run(add_video(self.db, f"a{i}", i, added_by_user_id=f"adder{i}", added_at=T0 + timedelta(days=i)))
        queried = []
        real_find = self.db.users.find

        def spy(flt=None, projection=None):
            queried.append(flt)
            return real_find(flt, projection)

        with patch.object(self.db.users, "find", side_effect=spy):
            body = self.page(admin, page=2, page_size=2)
        self.assertEqual(self.ids(body), ["a2", "a1"])
        self.assertEqual([e["added_by_email"] for e in body["items"]], ["adder2@example.com", "adder1@example.com"])
        self.assertEqual((body["total"], body["page"], body["page_size"]), (5, 2, 2))
        self.assertEqual(len(queried), 1)  # one batched lookup, for this page's adders only
        self.assertEqual(sorted(queried[0]["id"]["$in"]), ["adder1", "adder2"])
        for viewer in (user, None):
            for item in self.page(viewer, page=2, page_size=2)["items"]:
                self.assertFalse({"added_by_email", "added_by_deleted", "added_at"} & item.keys())

    def test_failure_message_is_per_viewer(self):
        payer = run(make_user(self.db, "u1", "u1@example.com"))
        other = run(make_user(self.db, "u2", "u2@example.com"))
        run(add_video(self.db, "q1", 1, 0.0, status="questions_failed", failure_reason="quota_exceeded",
                      failure_message="אין מספיק מכסה: אישי", quota_user_id="u1", reserved_seconds=60))
        seen = {name: self.page(viewer)["items"][0]["video"] for name, viewer in
                (("payer", payer), ("other", other), ("guest", None))}
        self.assertEqual(seen["payer"]["failure_message"], "אין מספיק מכסה: אישי")
        general = "העיבוד נכשל בשל מגבלות מכסה. אפשר לנסות שוב. " + CONTACT
        self.assertEqual((seen["other"]["failure_message"], seen["guest"]["failure_message"]), (general, general))
        for video in seen.values():
            self.assertFalse({"quota_user_id", "reserved_seconds"} & video.keys())


class TestOldEndpointUnchanged(LibraryTestCase):
    def test_get_content_scope_all_is_still_a_capped_list(self):
        for i in range(205):
            run(add_video(self.db, f"v{i:03d}", i, title=f"video {i:03d}"))
        r = self.get("/api/content", scope="all")
        body = r.json()
        self.assertIsInstance(body, list)
        self.assertEqual((len(body), body[0]["video_id"], body[-1]["video_id"]), (200, "v204", "v005"))
        self.assertEqual(set(body[0]), {"id", "user_id", "video_id", "video", "created_at", "already_exists"})
        # Its in-memory search over the newest 200 is unchanged (the classes view relies on it).
        self.assertEqual(self.get("/api/content", scope="all", search="video 001").json(), [])
        self.assertEqual(self.ids(self.page(search="video 001")), ["v001"])

    def test_library_route_is_not_taken_for_a_content_id(self):
        run(add_video(self.db, "x1", 1))
        self.assertEqual(self.get("/api/content/lib-x1").json()["video_id"], "x1")
        self.assertIn("items", self.get("/api/content/library").json())


if __name__ == "__main__":
    unittest.main()
