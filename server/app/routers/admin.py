"""Admin-only endpoints. Admin = email listed in ADMIN_EMAILS AND verified (auth_service.is_admin).

DELETE /api/admin/videos/{video_id} — delete any shared video, whatever its status.
POST /api/admin/backfill-durations — store the real YouTube duration of older videos.
"""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status

from server.app.config import settings
from server.app.database import get_db
from server.app.services import video_queue
from server.app.services.auth_service import get_current_user, is_admin
from server.app.services.youtube_service import (
    YOUTUBE_BATCH_SIZE, YouTubeLookupError, fetch_durations_batch)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin", tags=["admin"])

ADMIN_ONLY_MESSAGE = "פעולה זו מותרת למנהלים בלבד"


@router.delete("/videos/{video_id}")
async def admin_delete_video(video_id: str, current_user: dict = Depends(get_current_user)):
    """Remove the video for everyone: the shared record, every user's link to it and its
    class entries. Sessions are kept (marked video_removed). No tombstone is written, so
    adding the video again is a first creation with a new id."""
    if not is_admin(current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"message": ADMIN_ONLY_MESSAGE})

    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    video = await db.videos.find_one({"id": video_id})
    if not video:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})
    youtube_id = video["youtube_id"]

    # Every id that may refer to this video: its library id and all users' content links.
    link_ids = [c["id"] async for c in db.content.find({"video_id": video_id}, {"id": 1})]
    refs = [f"lib-{video_id}"] + link_ids

    # 1. Sessions are kept (scores stay); mark them so they show "הסרטון הוסר".
    await db.sessions.update_many(
        {"$or": [{"youtube_id": youtube_id}, {"content_id": {"$in": refs}}]},
        {"$set": {"video_removed": True}},
    )
    # 2. The shared record, then every user's link and every class entry.
    await db.videos.delete_one({"id": video_id})
    await db.content.delete_many({"video_id": video_id})
    await db.classes.update_many(
        {"$or": [{"content_ids": {"$in": refs}}, {"removed_content_ids": {"$in": refs}}]},
        {"$pull": {"content_ids": {"$in": refs}, "removed_content_ids": {"$in": refs}}},
    )
    # 3. No tombstone: drop a faulty-video one if it exists, so a re-add starts fresh.
    await db.deleted_videos.delete_many({"youtube_id": youtube_id})
    # 4. Free its processing slot (no quota refund) and start the payer's next queued video.
    await video_queue.release_after_admin_delete(db, video)

    return {"message": "הסרטון נמחק לכל המשתמשים"}


# Videos whose stored duration is not the real one from YouTube (transcript-based or none).
NEEDS_REAL_DURATION = {"duration_source": {"$ne": "youtube"}}


@router.post("/backfill-durations")
async def backfill_durations(
    dry_run: bool = Query(False),
    limit: int = Query(500, ge=1, le=5000),
    current_user: dict = Depends(get_current_user),
):
    """Look up the real duration of videos that don't have it yet, 50 per videos.list call
    (1 API unit each), at most `limit` videos per run. Safe to run again: only videos still
    needing it are touched. Videos YouTube doesn't return (private, deleted) are skipped and
    counted; they get duration_lookup_at so later runs check them after the others."""
    if not is_admin(current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"message": ADMIN_ONLY_MESSAGE})

    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    pending = await db.videos.count_documents(NEEDS_REAL_DURATION)
    summary = {"dry_run": dry_run, "pending": pending, "checked": 0, "updated": 0,
               "skipped": 0, "api_calls": 0, "error": None}
    if dry_run:
        summary["would_check"] = min(pending, limit)
        return summary
    if not settings.YOUTUBE_API_KEY.strip():
        summary["error"] = "YOUTUBE_API_KEY is not set on the server."
        return summary

    # Never-looked-up videos first (missing duration_lookup_at sorts first), oldest first.
    videos = await db.videos.find(NEEDS_REAL_DURATION, {"id": 1, "youtube_id": 1}).sort(
        [("duration_lookup_at", 1), ("created_at", 1)]).to_list(length=limit)

    for start in range(0, len(videos), YOUTUBE_BATCH_SIZE):
        batch = videos[start:start + YOUTUBE_BATCH_SIZE]
        summary["api_calls"] += 1
        try:
            durations = await fetch_durations_batch(list(dict.fromkeys(v["youtube_id"] for v in batch)))
        except YouTubeLookupError as e:
            # Stop here: what was stored so far stays, the rest is picked up by the next run.
            summary["error"] = e.message
            break
        now = datetime.now(timezone.utc)
        for v in batch:
            summary["checked"] += 1
            seconds = durations.get(v["youtube_id"])
            if seconds:
                res = await db.videos.update_one(
                    {"id": v["id"], **NEEDS_REAL_DURATION},
                    {"$set": {"duration_seconds": float(seconds), "duration_source": "youtube"},
                     "$unset": {"duration_lookup_at": ""}})
                summary["updated"] += res.modified_count
            else:
                summary["skipped"] += 1
                await db.videos.update_one({"id": v["id"]}, {"$set": {"duration_lookup_at": now}})

    summary["remaining"] = await db.videos.count_documents(NEEDS_REAL_DURATION)
    logger.info(
        f"Duration backfill: checked={summary['checked']} updated={summary['updated']} "
        f"skipped={summary['skipped']} api_calls={summary['api_calls']} error={summary['error'] is not None}")
    return summary
