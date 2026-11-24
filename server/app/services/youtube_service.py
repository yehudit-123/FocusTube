"""YouTube integration service.
Handles video ID extraction, oEmbed metadata retrieval, and transcript fetching.
"""

import re
import logging
from typing import Optional, List, Dict, Any, Tuple
import httpx
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    TranscriptsDisabled,
    NoTranscriptFound,
    VideoUnavailable,
)

logger = logging.getLogger(__name__)

YOUTUBE_REGEX = re.compile(
    r'(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})'
)

# YouTube uses "iw" for Hebrew; "he" is kept as a fallback.
HEBREW_CODES = ["iw", "he"]
ENGLISH_CODES = ["en", "en-US", "en-GB"]


def extract_youtube_id(url_or_id: str) -> Optional[str]:
    """Extracts an 11-character YouTube video ID from a URL or raw string."""
    cleaned = url_or_id.strip()
    if re.fullmatch(r'^[a-zA-Z0-9_-]{11}$', cleaned):
        return cleaned

    match = YOUTUBE_REGEX.search(cleaned)
    if match:
        return match.group(1)
    return None


async def fetch_video_metadata(youtube_id: str) -> Dict[str, Any]:
    """Fetches public video metadata via YouTube oEmbed API (no API key required)."""
    oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={youtube_id}&format=json"
    title = f"סרטון YouTube ({youtube_id})"
    author = "YouTube"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(oembed_url)
            if resp.status_code == 200:
                data = resp.json()
                title = data.get("title", title)
                author = data.get("author_name", author)
    except Exception as e:
        logger.warning(f"Failed to fetch oEmbed metadata for {youtube_id}: {e}")

    return {
        "youtube_id": youtube_id,
        "title": title,
        "author": author,
    }


_ISO_DURATION = re.compile(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")
YOUTUBE_VIDEOS_API = "https://www.googleapis.com/youtube/v3/videos"


def parse_iso8601_duration(value: str) -> Optional[int]:
    """'PT1H2M3S' -> 3723 seconds. None when it cannot be parsed."""
    match = _ISO_DURATION.match(value or "")
    if not match or not any(match.groups()):
        return None
    days, hours, minutes, seconds = (int(g) if g else 0 for g in match.groups())
    return ((days * 24 + hours) * 60 + minutes) * 60 + seconds


async def fetch_video_details(youtube_id: str) -> Optional[Dict[str, Any]]:
    """Duration and live status from the YouTube Data API v3, or None when unknown
    (no YOUTUBE_API_KEY, timeout, API quota, 4xx/5xx, video not found).

    Returns {"duration_seconds": int | None, "live": bool}. "live" is True for live and
    upcoming streams. The key is sent in a header, never in the URL (httpx logs URLs).
    """
    # Imported here so this module keeps working without settings in tests.
    from server.app.config import settings

    key = settings.YOUTUBE_API_KEY.strip()
    if not key:
        return None
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                YOUTUBE_VIDEOS_API,
                params={"part": "contentDetails,snippet", "id": youtube_id},
                headers={"X-Goog-Api-Key": key},
            )
        if resp.status_code != 200:
            logger.warning(f"YouTube Data API returned HTTP {resp.status_code}; duration unknown at add time.")
            return None
        items = resp.json().get("items") or []
        if not items:
            return None
        item = items[0]
        live = (item.get("snippet") or {}).get("liveBroadcastContent") in ("live", "upcoming")
        duration = parse_iso8601_duration((item.get("contentDetails") or {}).get("duration", ""))
        return {"duration_seconds": duration if duration else None, "live": live}
    except Exception as e:
        logger.warning(f"YouTube Data API call failed ({type(e).__name__}); duration unknown at add time.")
        return None


YOUTUBE_BATCH_SIZE = 50  # videos.list accepts up to 50 ids per call (1 API unit per call)


class YouTubeLookupError(Exception):
    """A batch lookup could not be done. `message` is safe to log and return: it never
    contains the key."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


async def fetch_durations_batch(youtube_ids: List[str]) -> Dict[str, int]:
    """Real durations for up to 50 videos in one videos.list call: {youtube_id: seconds}.

    Videos YouTube does not return (private, deleted) or without a duration (live) are
    simply missing from the result. Raises YouTubeLookupError when there is no key or the
    call fails. The key is sent in a header, never in the URL (httpx logs URLs).
    """
    from server.app.config import settings

    if len(youtube_ids) > YOUTUBE_BATCH_SIZE:
        raise ValueError("At most 50 ids per call")
    key = settings.YOUTUBE_API_KEY.strip()
    if not key:
        raise YouTubeLookupError("YOUTUBE_API_KEY is not set on the server.")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                YOUTUBE_VIDEOS_API,
                params={"part": "contentDetails", "id": ",".join(youtube_ids),
                        "maxResults": YOUTUBE_BATCH_SIZE},
                headers={"X-Goog-Api-Key": key},
            )
    except Exception as e:
        raise YouTubeLookupError(f"YouTube Data API call failed ({type(e).__name__}).")
    if resp.status_code != 200:
        raise YouTubeLookupError(f"YouTube Data API returned HTTP {resp.status_code}.")
    try:
        items = resp.json().get("items") or []
    except Exception as e:
        raise YouTubeLookupError(f"YouTube Data API returned an invalid response ({type(e).__name__}).")
    durations = {}
    for item in items:
        seconds = parse_iso8601_duration((item.get("contentDetails") or {}).get("duration", ""))
        if item.get("id") and seconds:
            durations[item["id"]] = seconds
    return durations


def _pick_transcript(transcript_list):
    """Choose the best transcript: Hebrew manual, Hebrew generated,
    English manual, English generated, then any available."""
    attempts = [
        (transcript_list.find_manually_created_transcript, HEBREW_CODES),
        (transcript_list.find_generated_transcript, HEBREW_CODES),
        (transcript_list.find_manually_created_transcript, ENGLISH_CODES),
        (transcript_list.find_generated_transcript, ENGLISH_CODES),
    ]
    for finder, codes in attempts:
        try:
            return finder(codes)
        except NoTranscriptFound:
            continue

    # Fallback: first available transcript of any language
    for t in transcript_list:
        return t
    return None


def fetch_youtube_transcript(youtube_id: str) -> Tuple[Optional[List[Dict[str, Any]]], float]:
    """Fetches transcript entries with timestamps (youtube-transcript-api v1.x).
    Returns (entries, total_duration_seconds).
    Returns (None, 0.0) when no transcript exists. Other errors (network, blocking,
    code bugs) are logged with their real class name and re-raised so the caller
    can tell them apart from "no transcript".
    """
    try:
        api = YouTubeTranscriptApi()
        transcript_list = api.list(youtube_id)

        transcript_obj = _pick_transcript(transcript_list)
        if transcript_obj is None:
            logger.info(f"No transcript available for {youtube_id}")
            return None, 0.0

        logger.info(
            f"Using transcript for {youtube_id}: "
            f"language={transcript_obj.language_code}, "
            f"generated={transcript_obj.is_generated}"
        )

        fetched = transcript_obj.fetch()
        raw_entries = list(fetched)  # v1.x: FetchedTranscriptSnippet objects
        if not raw_entries:
            return None, 0.0

        formatted_entries = []
        for entry in raw_entries:
            formatted_entries.append({
                "text": str(entry.text).replace("\n", " ").strip(),
                "start": float(entry.start),
                "duration": float(entry.duration),
            })

        last = formatted_entries[-1]
        total_duration = last["start"] + last["duration"]
        return formatted_entries, total_duration

    except (TranscriptsDisabled, NoTranscriptFound, VideoUnavailable) as e:
        logger.info(f"Transcript not available for {youtube_id}: {type(e).__name__}")
        return None, 0.0
    except Exception as e:
        logger.error(
            f"Transcript fetch failed for {youtube_id}: {type(e).__name__}: {e}"
        )
        raise