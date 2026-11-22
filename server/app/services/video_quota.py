"""Per-user quota for processing NEW videos.

One document per user in the video_quota collection (_id = user id):
    {window_started_at, used_seconds}
Fixed window: it starts at the user's first charge and the whole quota resets
VIDEO_QUOTA_WINDOW_HOURS later; the next charge after that starts a new window.
Charges are a single conditional update, so concurrent charges can never exceed
the limit. Admins (auth_service.is_admin) are exempt.
"""

import math
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from server.app.config import settings
from server.app.services.auth_service import is_admin

ISRAEL_TZ = ZoneInfo("Asia/Jerusalem")


def _as_utc(value: datetime) -> datetime:
    # The Mongo client is not tz_aware, so stored datetimes come back naive (UTC).
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _now_ms() -> datetime:
    # Mongo keeps milliseconds only; using the same precision lets a stored
    # window_started_at be compared for equality later (refunds).
    now = datetime.now(timezone.utc)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


def window_length() -> timedelta:
    return timedelta(hours=settings.VIDEO_QUOTA_WINDOW_HOURS)


def limit_seconds_for(user: Optional[dict]) -> Optional[int]:
    """The user's whole quota in seconds, or None when exempt (admins)."""
    if not user or is_admin(user):
        return None
    hours = (settings.VIDEO_QUOTA_HOURS if user.get("email_verified") is True
             else settings.VIDEO_QUOTA_HOURS_UNVERIFIED)
    return int(round(hours * 3600))


async def quota_status(db, user: dict, now: Optional[datetime] = None) -> dict:
    """{limit_seconds, used_seconds, remaining_seconds, window_resets_at, exempt}."""
    now = now or _now_ms()
    limit = limit_seconds_for(user)
    if limit is None:
        return {"limit_seconds": None, "used_seconds": 0, "remaining_seconds": None,
                "window_resets_at": None, "exempt": True}
    used, resets_at = 0, None
    doc = await db.video_quota.find_one({"_id": user["id"]})
    if doc and doc.get("window_started_at"):
        end = _as_utc(doc["window_started_at"]) + window_length()
        if end > now:  # the window is still running
            used, resets_at = int(doc.get("used_seconds", 0)), end
    return {"limit_seconds": limit, "used_seconds": used, "remaining_seconds": max(0, limit - used),
            "window_resets_at": resets_at, "exempt": False}


async def reserve(db, user_id: str, seconds: int, limit: int,
                  now: Optional[datetime] = None) -> Optional[datetime]:
    """Charge `seconds` atomically. Returns the window_started_at the charge belongs to,
    or None when the remaining quota is not enough."""
    if seconds > limit:
        return None
    now = now or _now_ms()
    cutoff = now - window_length()
    window_over = {"$lte": ["$window_started_at", cutoff]}
    for _ in range(2):
        # One conditional update: a new window starts if the old one is over, otherwise
        # the charge is added only if it still fits. Two racing charges cannot both fit.
        doc = await db.video_quota.find_one_and_update(
            {"_id": user_id, "$or": [
                {"window_started_at": {"$lte": cutoff}},
                {"used_seconds": {"$lte": limit - seconds}},
            ]},
            [{"$set": {
                "window_started_at": {"$cond": [window_over, now, "$window_started_at"]},
                "used_seconds": {"$cond": [window_over, seconds, {"$add": ["$used_seconds", seconds]}]},
            }}],
            return_document=ReturnDocument.AFTER,
        )
        if doc:
            return _as_utc(doc["window_started_at"])
        if await db.video_quota.count_documents({"_id": user_id}, limit=1):
            return None  # the document exists: not enough quota left
        try:
            await db.video_quota.insert_one({"_id": user_id, "window_started_at": now, "used_seconds": seconds})
            return now
        except DuplicateKeyError:
            continue  # created concurrently: try the conditional update again
    return None


async def refund(db, user_id: str, seconds: int, window_started_at: datetime) -> None:
    """Give back a charge, only while the window it was made in is still the current one."""
    await db.video_quota.update_one(
        {"_id": user_id, "window_started_at": window_started_at},
        [{"$set": {"used_seconds": {"$max": [0, {"$subtract": ["$used_seconds", seconds]}]}}}],
    )


async def delete_for_user(db, user_id: str) -> None:
    await db.video_quota.delete_one({"_id": user_id})


# ---------------------------------------------------------------------------
# Hebrew texts
# ---------------------------------------------------------------------------

def _hours_he(n: int) -> str:
    return "שעה אחת" if n == 1 else f"{n} שעות"


def _minutes_he(n: int) -> str:
    return "דקה אחת" if n == 1 else f"{n} דקות"


def format_duration_he(seconds: float) -> str:
    """3600 -> 'שעה אחת', 9000 -> '2 שעות ו-30 דקות', 2700 -> '45 דקות'."""
    total_minutes = int(seconds // 60)
    hours, minutes = divmod(total_minutes, 60)
    if hours and minutes:
        # "ו" attaches to a word ("ודקה אחת") and takes a hyphen before a number ("ו-30 דקות").
        joiner = "ו" if minutes == 1 else "ו-"
        return f"{_hours_he(hours)} {joiner}{_minutes_he(minutes)}"
    if hours:
        return _hours_he(hours)
    if minutes:
        return _minutes_he(minutes)
    return "פחות מדקה" if seconds > 0 else "0 דקות"


def format_reset_he(resets_at: datetime, now: Optional[datetime] = None) -> str:
    """'בשעה 15:30', or 'מחר בשעה 15:30' when the reset is not today (Israel time)."""
    now = now or _now_ms()
    local = _as_utc(resets_at).astimezone(ISRAEL_TZ)
    prefix = "" if local.date() == _as_utc(now).astimezone(ISRAEL_TZ).date() else "מחר "
    return f"{prefix}בשעה {local:%H:%M}"


def contact_line() -> str:
    """The one place the contact address (CONTACT_EMAIL) goes into a message."""
    return f"אם יש צורך, ניתן לפנות אלינו במייל: {settings.CONTACT_EMAIL}"


def with_contact(text: str) -> str:
    """Quota and queue messages end with the contact line."""
    return f"{text} {contact_line()}"


def too_long_message(limit_seconds: int) -> str:
    hours = limit_seconds / 3600
    if hours == 1:
        return with_contact("הסרטון ארוך משעה אחת ולכן אי אפשר לעבד אותו.")
    shown = int(hours) if hours == int(hours) else round(hours, 1)
    return with_contact(f"הסרטון ארוך מ-{shown} שעות ולכן אי אפשר לעבד אותו.")


def insufficient_message(duration_seconds: float, remaining_seconds: int,
                         resets_at: Optional[datetime], now: Optional[datetime] = None) -> str:
    text = (f"אין מספיק מכסה: הסרטון באורך {format_duration_he(duration_seconds)}, "
            f"ונותרו לך {format_duration_he(remaining_seconds)}.")
    if resets_at:
        text += f" המכסה תתאפס {format_reset_he(resets_at, now)}."
    return with_contact(text)


def iso_utc(value: Optional[datetime]) -> Optional[str]:
    return _as_utc(value).isoformat().replace("+00:00", "Z") if value else None


def ceil_seconds(duration: float) -> int:
    return int(math.ceil(duration))
