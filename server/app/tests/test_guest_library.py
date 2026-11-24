"""Tests for guest read-only access to the shared video library."""

import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))


def _cursor(docs):
    cursor = MagicMock()
    cursor.to_list = AsyncMock(return_value=docs)
    cursor.sort = MagicMock(return_value=cursor)
    return cursor


def _video():
    return {
        "id": "video-1",
        "youtube_id": "youtube-1",
        "title": "Algebra basics",
        "duration_seconds": 120.0,
        "categories": ["מתמטיקה"],
        "segments": [],
        "status": "ready",
        "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
    }


@contextmanager
def _guest_client():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import server.app.routers.content as content_module

    db = MagicMock()
    db.videos.find = MagicMock(return_value=_cursor([_video()]))
    db.content.find = MagicMock(return_value=_cursor([]))
    app = FastAPI()
    app.include_router(content_module.router)

    with (
        patch.object(content_module, "get_db", return_value=db),
        patch.object(content_module, "recover_stuck_videos", new=AsyncMock()),
        patch.object(
            content_module,
            "load_video_or_placeholder",
            new=AsyncMock(return_value=content_module.VideoModel(**_video())),
        ),
    ):
        yield TestClient(app), db


class TestGuestLibrary(unittest.TestCase):
    def test_guest_can_search_and_filter_the_shared_library(self):
        with _guest_client() as (client, db):
            response = client.get("/api/content?scope=all&search=algebra&category=%D7%9E%D7%AA%D7%9E%D7%98%D7%99%D7%A7%D7%94")

        self.assertEqual(response.status_code, 200)
        item = response.json()[0]
        self.assertEqual(item["id"], "lib-video-1")
        self.assertIsNone(item["user_id"])
        self.assertEqual(item["video"]["title"], "Algebra basics")
        self.assertNotIn("added_by_email", item)
        db.content.find.assert_not_called()

    def test_guest_can_fetch_shared_library_video_details(self):
        with _guest_client() as (client, _db):
            response = client.get("/api/content/lib-video-1")

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["user_id"])
        self.assertEqual(response.json()["video"]["id"], "video-1")

    def test_guest_cannot_read_personal_content_or_other_scopes(self):
        with _guest_client() as (client, _db):
            personal = client.get("/api/content?scope=mine")
            private_item = client.get("/api/content/private-content-id")

        self.assertEqual(personal.status_code, 401)
        self.assertEqual(private_item.status_code, 404)


if __name__ == "__main__":
    unittest.main()
