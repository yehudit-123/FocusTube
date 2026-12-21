"""Password reset by email link.

POST /api/auth/password-reset/request  — public. 503 no provider, 404 no account, 400 email not
                                          verified, 429 already requested this hour, else 200 and
                                          the link is sent. Every answer carries a Hebrew message.
POST /api/auth/password-reset/validate — public; checks a token without consuming it.
POST /api/auth/password-reset/confirm  — public; sets the new password with a single-use token, revokes
                                          the user's existing tokens and returns the same response
                                          as /api/auth/login.

Only SHA-256 hashes of tokens and emails are stored. Tokens, links, emails and passwords are
never logged.
"""

import hashlib
import logging
import math
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from pymongo.errors import DuplicateKeyError

from server.app.config import settings
from server.app.database import get_db
from server.app.models.user import (
    LoginResponse,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    PasswordResetValidateRequest,
)
from server.app.services import login_lockout
from server.app.services.auth_service import (
    BUMP_TOKEN_VERSION,
    hash_password,
    login_response,
    token_version,
    verify_password,
)
from server.app.services.email_service import email_provider_configured, send_email_best_effort
from server.app.services.notification_emails import build_password_changed_email, build_password_reset_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth/password-reset", tags=["password-reset"])

# The link and the one-request-per-hour entry share one lifetime and expire at the same moment.
RESET_WINDOW = timedelta(minutes=60)

SENT_MESSAGE = "נשלח לך מייל עם קישור לאיפוס סיסמה, בדוק את תיבת המייל שלך"
NO_ACCOUNT_MESSAGE = "לא קיים חשבון עבור כתובת מייל זו. אנא נסה שוב."
NOT_VERIFIED_MESSAGE = "לא ניתן לאפס סיסמה עבור חשבון מייל שלא אומת, אנו מצטערים!"
UNAVAILABLE_MESSAGE = "שירות איפוס הסיסמה אינו זמין כרגע"
INVALID_TOKEN_MESSAGE = "הקישור אינו תקף או שפג תוקפו"
SAME_PASSWORD_MESSAGE = "הסיסמה החדשה חייבת להיות שונה מהסיסמה הנוכחית"


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _as_utc(value: datetime) -> datetime:
    # The Mongo client is not tz_aware, so stored datetimes come back naive (UTC).
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _rate_limited_message(minutes: int) -> str:
    when = "דקה" if minutes == 1 else f"{minutes} דקות"
    return (
        "ניתן לאפס את הסיסמה פעם אחת לשעה, למייל זה נשלח כבר מייל איפוס סיסמה, "
        f"אנא בדוק בתיבת הספאם או נסה בעוד {when}."
    )


def _db_or_503():
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})
    return db


async def _claim_request_slot(db, email_key: str, request_id: str, now: datetime,
                              expires_at: datetime) -> bool:
    """Atomically take this email's one request per hour. False when already taken.

    An entry past expires_at counts as free (the TTL monitor runs only about once a minute);
    taking it over is a single conditional update, so two racing requests cannot both win.
    """
    doc = {"_id": email_key, "request_id": request_id, "expires_at": expires_at}
    try:
        await db.password_reset_requests.insert_one(doc)
        return True
    except DuplicateKeyError:
        result = await db.password_reset_requests.update_one(
            {"_id": email_key, "expires_at": {"$lte": now}},
            {"$set": {"request_id": request_id, "expires_at": expires_at}},
        )
        return result.modified_count == 1


async def _minutes_until_next_request(db, email_key: str, now: datetime) -> int:
    """Whole minutes (rounded up, at least 1) until this email's entry expires."""
    doc = await db.password_reset_requests.find_one({"_id": email_key})
    if not doc or not doc.get("expires_at"):
        return 1
    seconds = (_as_utc(doc["expires_at"]) - now).total_seconds()
    return max(1, math.ceil(seconds / 60))


async def _send_reset_email(db, to: str, user_id: str, email_key: str, request_id: str,
                            subject: str, html: str) -> None:
    """Background task. If sending fails, release this request's token and rate-limit slot
    (only while they still belong to this request) so the user can retry right away."""
    if await send_email_best_effort(to, subject, html):
        return
    try:
        await db.password_reset_tokens.delete_one({"_id": user_id, "request_id": request_id})
        await db.password_reset_requests.delete_one({"_id": email_key, "request_id": request_id})
    except Exception as exc:
        logger.warning("Password reset cleanup after failed send failed: %s", type(exc).__name__)


@router.post("/request")
async def request_password_reset(req: PasswordResetRequest, background_tasks: BackgroundTasks):
    # a. No provider: checked first, for every email.
    if not email_provider_configured():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail={"message": UNAVAILABLE_MESSAGE})

    db = _db_or_503()
    now = datetime.now(timezone.utc)
    email = req.email.strip().lower()

    # b. No account.
    user = await db.users.find_one({"email": email})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail={"message": NO_ACCOUNT_MESSAGE})

    # c. Email not verified: nothing sent, rate limit untouched.
    if user.get("email_verified") is not True:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"message": NOT_VERIFIED_MESSAGE})

    # d. Verified, but already requested within the hour.
    email_key = _sha256(email)
    request_id = secrets.token_hex(16)
    expires_at = now + RESET_WINDOW
    if not await _claim_request_slot(db, email_key, request_id, now, expires_at):
        minutes = await _minutes_until_next_request(db, email_key, now)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"message": _rate_limited_message(minutes), "retry_after_minutes": minutes},
        )

    # e. Create the token (same expiry as the rate-limit entry) and send the link.
    token = secrets.token_urlsafe(32)
    # _id = user id: a new request replaces the user's previous token.
    await db.password_reset_tokens.replace_one(
        {"_id": user["id"]},
        {
            "token_hash": _sha256(token),
            "request_id": request_id,
            "created_at": now,
            "expires_at": expires_at,
        },
        upsert=True,
    )

    link = settings.APP_BASE_URL + "/reset-password?token=" + quote(token, safe="")
    subject, html = build_password_reset_email(user.get("display_name"), link)
    background_tasks.add_task(_send_reset_email, db, email, user["id"], email_key, request_id, subject, html)
    return {"status": "sent", "message": SENT_MESSAGE}


@router.post("/validate")
async def validate_password_reset_token(req: PasswordResetValidateRequest):
    """Checks the token (sent in the body, never in the URL) without consuming it."""
    db = _db_or_503()
    now = datetime.now(timezone.utc)
    record = await db.password_reset_tokens.find_one({"token_hash": _sha256(req.token), "expires_at": {"$gt": now}})
    if not record:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"message": INVALID_TOKEN_MESSAGE})
    return {"valid": True}


@router.post("/confirm", response_model=LoginResponse)
async def confirm_password_reset(req: PasswordResetConfirmRequest, background_tasks: BackgroundTasks):
    # Password rule failures are rejected (422) by the request model before this runs,
    # so they never touch the token.
    db = _db_or_503()
    now = datetime.now(timezone.utc)
    token_hash = _sha256(req.token)

    record = await db.password_reset_tokens.find_one({"token_hash": token_hash, "expires_at": {"$gt": now}})
    if not record:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"message": INVALID_TOKEN_MESSAGE})

    user = await db.users.find_one({"id": record["_id"]})
    if not user:
        await db.password_reset_tokens.delete_one({"_id": record["_id"], "token_hash": token_hash})
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"message": INVALID_TOKEN_MESSAGE})

    # Same as the current password: rejected, token kept so the user can try again.
    if user.get("password_hash") and verify_password(req.new_password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"message": SAME_PASSWORD_MESSAGE})

    new_hash = hash_password(req.new_password)

    # Single use: only the request that deletes the token may change the password.
    claimed = await db.password_reset_tokens.find_one_and_delete(
        {"_id": record["_id"], "token_hash": token_hash, "expires_at": {"$gt": now}}
    )
    if not claimed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"message": INVALID_TOKEN_MESSAGE})

    # Revokes every existing token; the response below logs in at the new version.
    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": new_hash}, **BUMP_TOKEN_VERSION})
    await login_lockout.reset(db, user["email"])

    subject, html = build_password_changed_email(user.get("display_name"), user["email"])
    background_tasks.add_task(send_email_best_effort, user["email"], subject, html)

    return login_response(user, token_version(user) + 1)
