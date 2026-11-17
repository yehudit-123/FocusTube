"""Login lockout: 5 consecutive failed logins for an email lock it for 15 minutes.

One document per email in the login_attempts collection (_id = lowercased email),
for registered and unregistered emails alike. A TTL index on expires_at removes
old documents; the code also treats an expired document as a fresh start, because
the TTL monitor runs only about once a minute. Passwords are never stored or logged.
"""

import math
from datetime import datetime, timedelta, timezone
from typing import Optional

from pymongo import ReturnDocument

MAX_FAILED_ATTEMPTS = 5
LOCK_MINUTES = 15
WINDOW = timedelta(minutes=LOCK_MINUTES)

WRONG_CREDENTIALS_MESSAGE = "אימייל או סיסמה שגויים"
LOCKED_NOW_MESSAGE = "החשבון ננעל ל-15 דקות עקב ריבוי ניסיונות"


def _as_utc(value: datetime) -> datetime:
    # The Mongo client is not tz_aware, so stored datetimes come back naive (UTC).
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def locked_minutes_left(db, email: str) -> Optional[int]:
    """Whole minutes (rounded up) until the lock ends, or None when not locked."""
    now = datetime.now(timezone.utc)
    doc = await db.login_attempts.find_one({"_id": email, "locked_until": {"$gt": now}})
    if not doc:
        return None
    seconds = (_as_utc(doc["locked_until"]) - now).total_seconds()
    return max(1, math.ceil(seconds / 60))


async def register_failure(db, email: str) -> int:
    """Atomically counts one failed login and returns the new count. A count left
    from more than 15 minutes ago starts over at 1. The fifth failure sets the lock."""
    now = datetime.now(timezone.utc)
    doc = await db.login_attempts.find_one_and_update(
        {"_id": email},
        [
            {"$set": {"count": {"$cond": [
                {"$gt": ["$expires_at", now]},
                {"$add": [{"$ifNull": ["$count", 0]}, 1]},
                1,
            ]}}},
            {"$set": {
                "expires_at": now + WINDOW,
                "locked_until": {"$cond": [
                    {"$gte": ["$count", MAX_FAILED_ATTEMPTS]}, now + WINDOW, None,
                ]},
            }},
        ],
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return doc["count"]


async def reset(db, email: str) -> None:
    await db.login_attempts.delete_one({"_id": email})


def failure_message(count: int) -> str:
    left = MAX_FAILED_ATTEMPTS - count
    if left >= 3:
        return WRONG_CREDENTIALS_MESSAGE
    if left == 2:
        return f"{WRONG_CREDENTIALS_MESSAGE}. נותרו 2 ניסיונות"
    return f"{WRONG_CREDENTIALS_MESSAGE}. נותר ניסיון אחד"


def locked_message(minutes: int) -> str:
    when = "דקה אחת" if minutes == 1 else f"{minutes} דקות"
    return f"החשבון נעול עקב ריבוי ניסיונות. ניתן לנסות שוב בעוד {when}"
