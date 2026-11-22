"""Per-user processing queue for NEW videos, and the quota charge/refund around it.

- At most MAX_PROCESSING_PER_USER videos per user are 'processing' at once. The slots are
  an atomic counter per user (video_slots collection, _id = user id); a video that holds a
  slot has slot_held=True, so its slot is released exactly once.
- Further videos are 'queued' and started oldest first (queued_at) when a slot frees up.
- The quota is reserved when a video starts (if its duration is known) or right after its
  transcript (if not). The video stores quota_user_id, reserved_seconds and
  window_started_at; a failure refunds exactly that, once (quota_refunded).
"""

import asyncio
import logging
from datetime import datetime
from typing import Optional, Tuple

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from server.app.config import settings
from server.app.services import video_quota

logger = logging.getLogger(__name__)

MAX_PROCESSING_PER_USER = 2

QUEUE_FULL_MESSAGE = "יש לך כבר {n} סרטונים שממתינים בתור לעיבוד. אפשר להוסיף סרטון חדש כשאחד מהם יתחיל לעבור עיבוד."
LIVE_MESSAGE = "אי אפשר לעבד שידור חי או שידור מתוכנן"
CANCELLED_MESSAGE = "העיבוד בוטל כי החשבון שהוסיף את הסרטון נמחק. אפשר לנסות שוב."

# Strong references to running tasks (asyncio keeps only weak ones).
_tasks: set = set()


def _spawn(coro) -> None:
    task = asyncio.get_running_loop().create_task(coro)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


# ---------------------------------------------------------------------------
# Slots
# ---------------------------------------------------------------------------

async def _claim_slot(db, user_id: str) -> bool:
    for _ in range(2):
        res = await db.video_slots.update_one(
            {"_id": user_id, "active": {"$lt": MAX_PROCESSING_PER_USER}}, {"$inc": {"active": 1}})
        if res.matched_count:
            return True
        if await db.video_slots.count_documents({"_id": user_id}, limit=1):
            return False
        try:
            await db.video_slots.insert_one({"_id": user_id, "active": 1})
            return True
        except DuplicateKeyError:
            continue
    return False


async def _release_slot(db, user_id: str) -> None:
    await db.video_slots.update_one({"_id": user_id, "active": {"$gt": 0}}, {"$inc": {"active": -1}})


# ---------------------------------------------------------------------------
# Queue
# ---------------------------------------------------------------------------

async def queued_count(db, user_id: str) -> int:
    return await db.videos.count_documents({"quota_user_id": user_id, "status": "queued"})


async def queue_full_message(db, user_id: str) -> Optional[str]:
    """The Hebrew message when the user's queue is full, else None."""
    if await queued_count(db, user_id) >= settings.MAX_QUEUED_PER_USER:
        return video_quota.with_contact(QUEUE_FULL_MESSAGE.format(n=settings.MAX_QUEUED_PER_USER))
    return None


async def precheck_new_processing(db, user: dict, duration_seconds: Optional[float], live: bool = False) -> None:
    """Checks before a new processing is queued (add or retry). Raises HTTPException:
    422 for a live/upcoming stream or a video longer than the whole quota, 429 when the
    remaining quota is not enough (with remaining_seconds and resets_at) or the queue is full.
    Without a known duration only the live and queue checks apply (quota is checked later)."""
    from fastapi import HTTPException, status

    if live:
        raise HTTPException(status_code=422, detail={"message": LIVE_MESSAGE})
    limit = video_quota.limit_seconds_for(user)
    if limit is not None and duration_seconds:
        seconds = video_quota.ceil_seconds(duration_seconds)
        if seconds > limit:
            raise HTTPException(status_code=422,
                                detail={"message": video_quota.too_long_message(limit)})
        quota = await video_quota.quota_status(db, user)
        if seconds > quota["remaining_seconds"]:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail={
                "message": video_quota.insufficient_message(
                    seconds, quota["remaining_seconds"], quota["window_resets_at"]),
                "remaining_seconds": quota["remaining_seconds"],
                "resets_at": video_quota.iso_utc(quota["window_resets_at"]),
            })
    full = await queue_full_message(db, user["id"])
    if full:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail={"message": full})


async def start_next_for_user(db, user_id: str) -> None:
    """Start the user's oldest queued videos while a slot is free."""
    while await _claim_slot(db, user_id):
        now = video_quota._now_ms()
        # Atomic queued -> processing: two instances can never start the same video.
        video = await db.videos.find_one_and_update(
            {"quota_user_id": user_id, "status": "queued"},
            {"$set": {"status": "processing", "processing_started_at": now, "slot_held": True,
                      "failure_reason": None, "failure_message": None}},
            sort=[("queued_at", 1)],
            return_document=ReturnDocument.AFTER,
        )
        if not video:
            await _release_slot(db, user_id)
            return
        await _begin(db, video, now)


async def _begin(db, video: dict, now: datetime) -> None:
    duration = video.get("known_duration_seconds")
    if duration:
        failure = await _reserve_for_video(db, video, duration, now)
        if failure:
            await fail_video(db, video["id"], *failure)
            return
    # Imported here: the processor imports this module.
    from server.app.services import video_processor
    _spawn(video_processor.process_video_background(video["id"], video["youtube_id"]))


async def resume_all(db) -> None:
    """At startup: start queued videos for every user that has a free slot."""
    user_ids = await db.videos.distinct("quota_user_id", {"status": "queued"})
    for user_id in user_ids:
        if user_id:
            await start_next_for_user(db, user_id)


# ---------------------------------------------------------------------------
# Quota around processing
# ---------------------------------------------------------------------------

async def _reserve_for_video(db, video: dict, duration: float, now: datetime) -> Optional[Tuple[str, str]]:
    """Reserve the video's duration for its quota user. Returns (failure_reason, message)
    when it cannot be processed, else None. Exempt (or deleted) users are not charged."""
    user = await db.users.find_one({"id": video.get("quota_user_id")})
    limit = video_quota.limit_seconds_for(user) if user else None
    if limit is None:
        return None
    seconds = video_quota.ceil_seconds(duration)
    if seconds > limit:
        return "video_too_long", video_quota.too_long_message(limit)
    window_started_at = await video_quota.reserve(db, user["id"], seconds, limit, now)
    if window_started_at is None:
        status = await video_quota.quota_status(db, user, now)
        return "quota_exceeded", video_quota.insufficient_message(
            seconds, status["remaining_seconds"], status["window_resets_at"], now)
    await db.videos.update_one({"id": video["id"]}, {"$set": {
        "reserved_seconds": seconds, "window_started_at": window_started_at, "quota_refunded": False}})
    return None


async def reserve_after_transcript(db, video_id: str, duration: float) -> Optional[Tuple[str, str]]:
    """Called by the processor once the transcript's duration is known, before question
    generation. No-op if the duration was already reserved when the video started."""
    video = await db.videos.find_one({"id": video_id})
    if not video or video.get("reserved_seconds"):
        return None
    return await _reserve_for_video(db, video, duration, video_quota._now_ms())


async def _refund_video(db, video_id: str) -> None:
    # Marked refunded atomically first, so a refund can never happen twice.
    video = await db.videos.find_one_and_update(
        {"id": video_id, "reserved_seconds": {"$gt": 0}, "quota_refunded": False},
        {"$set": {"quota_refunded": True}})
    if video and video.get("window_started_at"):
        await video_quota.refund(db, video["quota_user_id"], video["reserved_seconds"],
                                 video_quota._as_utc(video["window_started_at"]))


async def finish(db, video_id: str) -> None:
    """After a video's processing ended (status already ready or questions_failed):
    refund a failure, free its slot, and start the user's next queued video."""
    video = await db.videos.find_one({"id": video_id})
    if not video:
        return
    if video.get("status") == "questions_failed":
        await _refund_video(db, video_id)
    held = await db.videos.find_one_and_update(
        {"id": video_id, "slot_held": True}, {"$set": {"slot_held": False}})
    user_id = video.get("quota_user_id")
    if held and user_id:
        await _release_slot(db, user_id)
    if user_id:
        await start_next_for_user(db, user_id)


async def fail_video(db, video_id: str, reason: str, message: str) -> None:
    """Fail a video before or during processing with a quota-style reason and message."""
    await db.videos.update_one({"id": video_id}, {"$set": {
        "status": "questions_failed", "failure_reason": reason, "failure_message": message,
        "processed_at": video_quota._now_ms()}})
    await finish(db, video_id)


async def release_after_admin_delete(db, video: dict) -> None:
    """An admin deleted the video: free its slot (no refund) and start the next one."""
    user_id = video.get("quota_user_id")
    if video.get("slot_held") and user_id:
        await _release_slot(db, user_id)
    if user_id:
        await start_next_for_user(db, user_id)


async def cleanup_for_deleted_user(db, user_id: str) -> None:
    """Account deletion: drop the quota and slot documents, and cancel queued videos."""
    await video_quota.delete_for_user(db, user_id)
    await db.video_slots.delete_one({"_id": user_id})
    await db.videos.update_many(
        {"quota_user_id": user_id, "status": "queued"},
        {"$set": {"status": "questions_failed", "failure_reason": "queue_cancelled",
                  "failure_message": CANCELLED_MESSAGE, "processed_at": video_quota._now_ms()}})
