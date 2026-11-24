"""Asynchronous video processor for FocusTube.
Coordinates transcript retrieval, segmentation, Gemini question generation, and database updates.
"""

import asyncio
import uuid
import logging
from datetime import datetime, timezone
from server.app.database import get_db
from server.app.services.youtube_service import fetch_video_metadata
from server.app.services.transcript_service import (
    TRANSCRIPT_SOURCE_GEMINI,
    TranscriptFallbackError,
    fetch_transcript_with_source,
)
from server.app.services import video_queue
from server.app.services.segmentation import segment_transcript, format_segments_for_gemini
from server.app.services.gemini_service import call_gemini_api

logger = logging.getLogger(__name__)


async def process_video_background(video_id: str, youtube_id: str):
    """Background task to fetch transcript, segment, and generate questions via Gemini.
    Always ends with video_queue.finish: refund on failure, free the slot, start the next."""
    db = get_db()
    if db is None:
        logger.error("DB connection not available for background processing")
        return

    try:
        await _process(db, video_id, youtube_id)
    finally:
        try:
            await video_queue.finish(db, video_id)
        except Exception as e:
            logger.error(f"Queue/quota bookkeeping failed for video {video_id}: {type(e).__name__}")


async def _store_transcript_duration(db, video_id: str, total_duration: float) -> None:
    """Store the transcript's duration for display, unless the real one from the YouTube
    Data API is already stored (at add time or by the admin backfill). Atomic: the
    condition is in the filter. Segmentation, Gemini and the quota use total_duration."""
    await db.videos.update_one(
        {"id": video_id, "duration_source": {"$ne": "youtube"}},
        {"$set": {"duration_seconds": total_duration, "duration_source": "transcript"}},
    )


async def _process(db, video_id: str, youtube_id: str):
    try:
        # 1. Fetch metadata
        meta = await fetch_video_metadata(youtube_id)
        title = meta.get("title", f"YouTube Video ({youtube_id})")

        # 2. Fetch transcript
        # Synchronous network call: run in a worker thread so the event loop stays free.
        try:
            entries, total_duration, transcript_source = await asyncio.to_thread(
                fetch_transcript_with_source, youtube_id)
        except TranscriptFallbackError as e:
            logger.warning(f"Transcript fallback failed for video {youtube_id}: {e.reason}")
            await db.videos.update_one(
                {"id": video_id},
                {"$set": {
                    "title": title,
                    "status": "questions_failed",
                    "failure_reason": e.reason,
                    "categories": ["אחר"],
                    "processed_at": datetime.now(timezone.utc)
                }}
            )
            return
        if not entries or total_duration <= 0:
            logger.info(f"No transcript found for video {youtube_id}")
            await db.videos.update_one(
                {"id": video_id},
                {"$set": {
                    "title": title,
                    "status": "questions_failed",
                    "failure_reason": "no_transcript",
                    "categories": ["אחר"],
                    "processed_at": datetime.now(timezone.utc)
                }}
            )
            return

        # 2b. Quota, when the duration was not known at add time: checked here, before
        #     question generation. On the Gemini-fallback path Gemini already transcribed.
        if transcript_source == TRANSCRIPT_SOURCE_GEMINI:
            logger.info("Quota checked after the Gemini transcript fallback (path=gemini_fallback).")
        quota_failure = await video_queue.reserve_after_transcript(db, video_id, total_duration)
        if quota_failure:
            reason, message = quota_failure
            await db.videos.update_one(
                {"id": video_id},
                {"$set": {
                    "title": title,
                    "status": "questions_failed",
                    "failure_reason": reason,
                    "failure_message": message,
                    "categories": ["אחר"],
                    "processed_at": datetime.now(timezone.utc)
                }}
            )
            return

        # 3. Deterministic segmentation
        segments = segment_transcript(entries, total_duration)
        if not segments:
            await db.videos.update_one(
                {"id": video_id},
                {"$set": {
                    "title": title,
                    "status": "questions_failed",
                    "failure_reason": "no_transcript",
                    "categories": ["אחר"],
                    "processed_at": datetime.now(timezone.utc)
                }}
            )
            return

        formatted_text = format_segments_for_gemini(segments)

        # 4. Call Gemini
        # call_gemini_api is synchronous (blocking HTTP); run it in a worker thread so
        # the event loop keeps serving other requests (including /health).
        ai_data, failure_reason = await asyncio.to_thread(
            call_gemini_api,
            video_title=title,
            total_duration_seconds=total_duration,
            formatted_segments=formatted_text,
            expected_segment_count=len(segments)
        )

        await _store_transcript_duration(db, video_id, total_duration)

        if failure_reason or not ai_data:
            logger.warning(f"AI generation failed for video {video_id}: {failure_reason}")
            # Construct fallback segment representations without questions
            saved_segments = []
            for seg in segments:
                saved_segments.append({
                    "index": seg["index"],
                    "start_seconds": seg["start_seconds"],
                    "end_seconds": seg["end_seconds"],
                    "title": f"קטע {seg['index'] + 1}",
                    "summary": "",
                    "text": seg["text"],
                    "questions": []
                })

            await db.videos.update_one(
                {"id": video_id},
                {"$set": {
                    "title": title,
                    "segments": saved_segments,
                    "status": "questions_failed",
                    "failure_reason": failure_reason,
                    "categories": ["אחר"],
                    "processed_at": datetime.now(timezone.utc)
                }}
            )
            return

        # 5. Success! Merge server's own timestamps with Gemini's content
        ai_segments = ai_data.get("segments", [])
        final_segments = []
        for seg in segments:
            idx = seg["index"]
            ai_seg = ai_segments[idx] if idx < len(ai_segments) else {}
            final_segments.append({
                "index": idx,
                "start_seconds": seg["start_seconds"],  # Server authoritative
                "end_seconds": seg["end_seconds"],      # Server authoritative
                "title": ai_seg.get("title", f"קטע {idx + 1}"),
                "summary": ai_seg.get("summary", ""),
                "text": seg["text"],
                "questions": ai_seg.get("questions", [])
            })

        await db.videos.update_one(
            {"id": video_id},
            {"$set": {
                "title": title,
                "categories": ai_data.get("categories", ["אחר"]),
                "segments": final_segments,
                "status": "ready",
                "failure_reason": None,
                "processed_at": datetime.now(timezone.utc)
            }}
        )
        logger.info(f"Video {video_id} ({youtube_id}) processed successfully with {len(final_segments)} segments.")

    except Exception as e:
        logger.error(f"Unexpected error in background processing for video {video_id}: {e}", exc_info=True)
        await db.videos.update_one(
            {"id": video_id},
            {"$set": {
                "status": "questions_failed",
                "failure_reason": "gemini_unavailable",
                "processed_at": datetime.now(timezone.utc)
            }}
        )
