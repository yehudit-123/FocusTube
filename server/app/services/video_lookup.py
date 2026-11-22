"""Helper that loads a video, or a 'deleted' placeholder built from its tombstone."""

import logging
from datetime import datetime, timezone, timedelta
from typing import Optional
from server.app.models.video import VideoModel

logger = logging.getLogger(__name__)

# A video that has been 'processing' for longer than this is treated as stuck
# (e.g. the Cloud Run instance running its background task was stopped).
STUCK_PROCESSING_AFTER = timedelta(minutes=15)


async def recover_stuck_videos(db) -> None:
    """Mark videos stuck in 'processing' as 'questions_failed' so the retry button works.

    Processing starts at created_at (first add), last_retry_at (retry) or
    processing_started_at (a queued video that started). A video is stuck only when ALL
    of them are older than the cutoff (or missing). Each recovered video counts as a
    failure: its quota reservation is refunded and its slot is freed. Errors are logged
    and swallowed so callers are never broken by it.
    """
    if db is None:
        return
    now = datetime.now(timezone.utc)
    cutoff = now - STUCK_PROCESSING_AFTER
    # processing_started_at: when a queued video (or a retry) actually started.
    stuck = {
        "status": "processing",
        "created_at": {"$not": {"$gte": cutoff}},
        "last_retry_at": {"$not": {"$gte": cutoff}},
        "processing_started_at": {"$not": {"$gte": cutoff}},
    }
    try:
        # Imported here: video_queue -> video_processor -> ... would be circular at import time.
        from server.app.services import video_queue

        recovered = 0
        candidate_ids = [v["id"] async for v in db.videos.find(stuck, {"id": 1})]
        for video_id in candidate_ids:
            # Each switch is atomic with the time condition in the filter, so several
            # instances can run this at once and a recently started video is never matched.
            doc = await db.videos.find_one_and_update(
                {"id": video_id, **stuck},
                {"$set": {
                    "status": "questions_failed",
                    "failure_reason": "gemini_unavailable",
                    "processed_at": now,
                }},
            )
            if doc:
                recovered += 1
                # A failure: refund the reservation, free the slot, start the next queued video.
                await video_queue.finish(db, video_id)
        if recovered:
            logger.warning(f"Recovered {recovered} video(s) stuck in 'processing'.")
    except Exception as e:
        logger.warning(f"Stuck-video recovery failed: {type(e).__name__}")


GENERAL_QUOTA_FAILURE = "העיבוד נכשל בשל מגבלות מכסה. אפשר לנסות שוב."


def video_model_for(doc: dict, viewer_id: Optional[str]) -> VideoModel:
    """The video as `viewer_id` may see it. Every API response builds videos here.

    failure_message is personal (remaining time, reset time, the payer's own limit, or
    that the payer's account was deleted), so only the user charged for that attempt
    (quota_user_id) sees it. Everyone else, guests included, gets a general text for a
    quota failure, or none (the client then shows the generic text for the reason).
    The quota bookkeeping fields are not part of VideoModel and are never returned.
    """
    data = dict(doc)
    if data.get("failure_message") and (not viewer_id or data.get("quota_user_id") != viewer_id):
        if data.get("failure_reason") in ("quota_exceeded", "video_too_long"):
            # Imported here: video_quota -> auth_service -> database (keeps this module light).
            from server.app.services.video_quota import with_contact
            data["failure_message"] = with_contact(GENERAL_QUOTA_FAILURE)
        else:
            data["failure_message"] = None
    return VideoModel(**data)


async def load_video_or_placeholder(db, video_id: str, viewer_id: Optional[str] = None) -> Optional[VideoModel]:
    """Return the real video (as `viewer_id` may see it), or a placeholder with status
    'deleted' if only a tombstone exists. Return None if neither exists (unknown/legacy id)."""
    video = await db.videos.find_one({"id": video_id})
    if video:
        return video_model_for(video, viewer_id)

    tomb = await db.deleted_videos.find_one({"video_id": video_id})
    if not tomb:
        return None

    return VideoModel(
        id=video_id,
        youtube_id=tomb["youtube_id"],
        title=tomb.get("title", ""),
        duration_seconds=0.0,
        categories=["אחר"],
        segments=[],
        status="deleted",
        failure_reason=None,
        created_at=tomb.get("deleted_at", datetime.now(timezone.utc)),
    )