"""Helper that loads a video, or a 'deleted' placeholder built from its tombstone."""

import logging
from datetime import datetime, timezone, timedelta
from typing import Optional
from server.app.models.video import VideoModel

logger = logging.getLogger(__name__)

# A video that has been 'processing' for longer than this is treated as stuck
# (e.g. the Cloud Run instance running its background task was stopped).
STUCK_PROCESSING_AFTER = timedelta(minutes=10)


async def recover_stuck_videos(db) -> None:
    """Mark videos stuck in 'processing' as 'questions_failed' so the retry button works.

    Processing starts at created_at (first add) or last_retry_at (retry). A video is
    stuck only when BOTH are older than the cutoff (or missing). This is one atomic
    update_many with the time condition in the filter, so it is safe to run from
    several instances at once, and a video whose processing started recently is never
    matched. Errors are logged and swallowed so callers are never broken by it.
    """
    if db is None:
        return
    now = datetime.now(timezone.utc)
    cutoff = now - STUCK_PROCESSING_AFTER
    try:
        result = await db.videos.update_many(
            {
                "status": "processing",
                "created_at": {"$not": {"$gte": cutoff}},
                "last_retry_at": {"$not": {"$gte": cutoff}},
            },
            {"$set": {
                "status": "questions_failed",
                "failure_reason": "gemini_unavailable",
                "processed_at": now,
            }},
        )
        if result.modified_count:
            logger.warning(f"Recovered {result.modified_count} video(s) stuck in 'processing'.")
    except Exception as e:
        logger.warning(f"Stuck-video recovery failed: {e}")


async def load_video_or_placeholder(db, video_id: str) -> Optional[VideoModel]:
    """Return the real video, or a placeholder with status 'deleted' if only a
    tombstone exists. Return None if neither exists (unknown/legacy id)."""
    video = await db.videos.find_one({"id": video_id})
    if video:
        return VideoModel(**video)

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