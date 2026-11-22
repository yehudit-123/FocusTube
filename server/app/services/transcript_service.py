"""Transcript retrieval with a Gemini fallback.

The normal path is youtube-transcript-api (fetch_youtube_transcript). On cloud
hosts YouTube often blocks those requests, so when it returns nothing or raises,
Gemini is asked to transcribe the public video directly from its YouTube URL.
"""

import json
import logging
import math
from typing import Any, Dict, List, Optional, Tuple

from google.genai import types

from server.app.config import settings
from server.app.services.youtube_service import fetch_youtube_transcript
from server.app.services.gemini_service import http_status_code, is_quota_error
from server.app.services.genai_client import make_genai_client, is_vertex, error_text

logger = logging.getLogger(__name__)


class TranscriptFallbackError(Exception):
    """The Gemini fallback failed (not "no speech"). .reason is a failure_reason value:
    "gemini_quota_exceeded" or "gemini_unavailable"."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


# Transcribing a whole video takes longer than generating questions from text.
GEMINI_TRANSCRIPT_TIMEOUT_MS = 600_000

TRANSCRIPT_PROMPT = """Transcribe the speech in this video, in the language that is spoken. Return ONLY a JSON array. Each item is {"start": <seconds from the start of the video, a number>, "duration": <seconds, a number>, "text": "<the spoken text>"}. Rules: items are consecutive and in chronological order. Each item covers roughly 3 to 10 seconds of speech and ends at a natural phrase boundary, with normal punctuation (periods, question marks) at the end of sentences. Do not summarize, translate, or add anything that was not said. Skip music and silence. If there is no speech, return []."""


TRANSCRIPT_SOURCE_YOUTUBE = "youtube"
TRANSCRIPT_SOURCE_GEMINI = "gemini"


def fetch_transcript_with_fallback(youtube_id: str) -> Tuple[Optional[List[Dict[str, Any]]], float]:
    """Same contract as fetch_youtube_transcript: (entries, total_duration) or (None, 0.0).
    Raises TranscriptFallbackError when the Gemini fallback itself fails."""
    entries, total_duration, _source = fetch_transcript_with_source(youtube_id)
    return entries, total_duration


def fetch_transcript_with_source(youtube_id: str) -> Tuple[Optional[List[Dict[str, Any]]], float, str]:
    """Like fetch_transcript_with_fallback, plus which path produced the transcript:
    TRANSCRIPT_SOURCE_YOUTUBE (no Gemini call yet) or TRANSCRIPT_SOURCE_GEMINI."""
    try:
        entries, total_duration = fetch_youtube_transcript(youtube_id)
        if entries and total_duration > 0:
            return entries, total_duration, TRANSCRIPT_SOURCE_YOUTUBE
        logger.warning(f"No YouTube transcript for {youtube_id}; falling back to Gemini.")
    except Exception as e:
        logger.warning(
            f"YouTube transcript fetch failed for {youtube_id} ({type(e).__name__}); falling back to Gemini."
        )

    entries, total_duration = _transcribe_with_gemini(youtube_id)
    return entries, total_duration, TRANSCRIPT_SOURCE_GEMINI


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _transcribe_with_gemini(youtube_id: str) -> Tuple[Optional[List[Dict[str, Any]]], float]:
    """Ask Gemini to transcribe the video from its URL.
    Returns (None, 0.0) for a real empty result (no speech, no API key); any Gemini
    failure is raised only as TranscriptFallbackError."""
    try:
        if not is_vertex() and not settings.gemini_api_key:
            logger.warning("Gemini transcript fallback skipped: no GEMINI_API_KEY configured.")
            return None, 0.0

        video_uri = f"https://www.youtube.com/watch?v={youtube_id}"
        # Vertex AI requires a mime type for fileUri; AI Studio is left as before.
        file_data = (types.FileData(file_uri=video_uri, mime_type="video/mp4") if is_vertex()
                     else types.FileData(file_uri=video_uri))

        client = make_genai_client()
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=types.Content(
                role="user",
                parts=[
                    types.Part(file_data=file_data),
                    types.Part(text=TRANSCRIPT_PROMPT),
                ],
            ),
            config=types.GenerateContentConfig(
                temperature=0,
                response_mime_type="application/json",
                http_options=types.HttpOptions(timeout=GEMINI_TRANSCRIPT_TIMEOUT_MS),
            ),
        )

        raw_text = (response.text or "").strip() if response else ""
        if raw_text.startswith("```"):
            lines = raw_text.splitlines()[1:]
            if lines and lines[-1].startswith("```"):
                lines = lines[:-1]
            raw_text = "\n".join(lines).strip()
        data = json.loads(raw_text) if raw_text else []

        if not isinstance(data, list):
            logger.warning(f"Gemini transcript for {youtube_id} is not a JSON array.")
            return None, 0.0

        entries = []
        for item in data:
            if not isinstance(item, dict):
                continue
            text = str(item.get("text") or "").replace("\n", " ").strip()
            start = item.get("start")
            duration = item.get("duration")
            if not text or not _is_number(start) or not _is_number(duration):
                continue
            if start < 0 or duration <= 0:
                continue
            entries.append({"text": text, "start": float(start), "duration": float(duration)})

        if not entries:
            logger.warning(f"Gemini returned no valid transcript entries for {youtube_id}.")
            return None, 0.0

        entries.sort(key=lambda e: e["start"])
        last = entries[-1]
        total_duration = last["start"] + last["duration"]
        logger.info(f"Gemini transcript for {youtube_id}: {len(entries)} entries, {total_duration:.1f}s.")
        return entries, total_duration

    except Exception as e:
        reason = "gemini_quota_exceeded" if is_quota_error(e) else "gemini_unavailable"
        logger.error(
            f"Gemini transcript fallback failed for {youtube_id}: {type(e).__name__}: {error_text(e)} "
            f"(model={settings.GEMINI_MODEL}, http_status={http_status_code(e)}, reason={reason})"
        )
        raise TranscriptFallbackError(reason) from None
