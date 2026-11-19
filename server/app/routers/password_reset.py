"""Password reset by email link.

POST /api/auth/password-reset/request — public; always 200 {"status":"sent"} (503 only when no
                                         email provider is configured). Sends a link only to an
                                         existing account with a verified email.
POST /api/auth/password-reset/confirm — public; sets the new password with a single-use token and
                                         returns the same response as /api/auth/login.

Only SHA-256 hashes of tokens and emails are stored. Tokens, links, emails and passwords are
never logged.
"""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from pymongo.errors import DuplicateKeyError

from server.app.config import settings
from server.app.database import get_db
from server.app.models.user import LoginResponse, PasswordResetConfirmRequest, PasswordResetRequest
from server.app.services import login_lockout
from server.app.services.auth_service import create_access_token, hash_password, verify_password
from server.app.services.email_service import email_provider_configured, send_email_best_effort
from server.app.services.notification_emails import build_password_changed_email, build_password_reset_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth/password-reset", tags=["password-reset"])

TOKEN_TTL = timedelta(minutes=30)
REQUEST_WINDOW = timedelta(hours=1)

SENT_RESPONSE = {"status": "sent"}
UNAVAILABLE_MESSAGE = "שירות איפוס הסיסמה אינו זמין כרגע"
INVALID_TOKEN_MESSAGE = "הקישור אינו תקף או שפג תוקפו"
SAME_PASSWORD_MESSAGE = "הסיסמה החדשה חייבת להיות שונה מהסיסמה הנוכחית"


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _db_or_503():
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})
    return db


async def _claim_request_slot(db, email_key: str, request_id: str, now: datetime) -> bool:
    """Atomically take this email's one request per hour. False when already taken.

    An entry past expires_at counts as free (the TTL monitor runs only about once a minute);
    taking it over is a single conditional update, so two racing requests cannot both win.
    """
    doc = {"_id": email_key, "request_id": request_id, "expires_at": now + REQUEST_WINDOW}
    try:
        await db.password_reset_requests.insert_one(doc)
        return True
    except DuplicateKeyError:
        result = await db.password_reset_requests.update_one(
            {"_id": email_key, "expires_at": {"$lte": now}},
            {"$set": {"request_id": request_id, "expires_at": now + REQUEST_WINDOW}},
        )
        return result.modified_count == 1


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
    # Checked first and for every email, so the 503 says nothing about any account.
    if not email_provider_configured():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail={"message": UNAVAILABLE_MESSAGE})

    db = _db_or_503()
    now = datetime.now(timezone.utc)
    email = req.email.strip().lower()
    email_key = _sha256(email)
    request_id = secrets.token_hex(16)

    # Applied to unknown and unverified emails too, so every answer looks the same.
    if not await _claim_request_slot(db, email_key, request_id, now):
        return SENT_RESPONSE

    user = await db.users.find_one({"email": email})
    if not user or user.get("email_verified") is not True:
        return SENT_RESPONSE

    token = secrets.token_urlsafe(32)
    # _id = user id: a new request replaces the user's previous token.
    await db.password_reset_tokens.replace_one(
        {"_id": user["id"]},
        {
            "token_hash": _sha256(token),
            "request_id": request_id,
            "created_at": now,
            "expires_at": now + TOKEN_TTL,
        },
        upsert=True,
    )

    link = settings.APP_BASE_URL + "/reset-password?token=" + quote(token, safe="")
    subject, html = build_password_reset_email(user.get("display_name"), link)
    background_tasks.add_task(_send_reset_email, db, email, user["id"], email_key, request_id, subject, html)
    return SENT_RESPONSE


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

    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": new_hash}})
    await login_lockout.reset(db, user["email"])

    subject, html = build_password_changed_email(user.get("display_name"), user["email"])
    background_tasks.add_task(send_email_best_effort, user["email"], subject, html)

    access_token = create_access_token({"sub": user["id"], "email": user["email"]})
    return LoginResponse(access_token=access_token, token_type="bearer", expires_in=86400)
