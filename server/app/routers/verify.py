"""Email verification endpoints.

POST /api/auth/verify/send    — sends a 6-digit code (requires login)
POST /api/auth/verify/confirm — checks the code, marks the user as verified (requires login)
"""

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status

from server.app.database import get_db
from server.app.models.user import UserResponse
from server.app.models.verification import VerifyCodeRequest, PreSendRequest, PreConfirmRequest
from server.app.services.auth_service import get_current_user
from server.app.services.email_service import EmailNotConfigured, send_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth/verify", tags=["verification"])

CODE_TTL_SECONDS = 600          # 10 minutes
COOLDOWN_SECONDS = 60           # 60 seconds between sends
MAX_ATTEMPTS = 5
SALT = b"focustube-email-verify-v1"


def _hash_code(code: str) -> str:
    """HMAC-SHA256 of the code with a static salt stored as hex."""
    return hmac.new(SALT, code.encode(), hashlib.sha256).hexdigest()


def _build_email_html(code: str, email: str) -> str:
    return f"""<!DOCTYPE html>
<html dir="rtl" lang="he">
<head><meta charset="utf-8"><title>אימות FocusTube</title></head>
<body style="font-family:Arial,sans-serif;background:#0f172a;color:#e2e8f0;padding:40px 20px;text-align:right;direction:rtl">
  <div style="max-width:480px;margin:0 auto;background:#1e293b;border-radius:16px;padding:32px;border:1px solid #334155">
    <h1 style="font-size:22px;color:#818cf8;margin:0 0 8px">FocusTube — אימות כתובת אימייל</h1>
    <p style="color:#94a3b8;margin:0 0 24px;font-size:14px">הקוד שלהלן תקף ל-10 דקות.</p>
    <div style="background:#0f172a;border-radius:12px;padding:28px;text-align:center;margin-bottom:24px">
      <span style="font-size:48px;font-weight:bold;letter-spacing:12px;color:#a5b4fc;font-family:monospace">{code}</span>
    </div>
    <p style="color:#94a3b8;font-size:13px;margin:0">
      הקוד נשלח לכתובת <strong style="color:#e2e8f0">{email}</strong>.<br>
      אם לא ביקשת אימות, ניתן להתעלם מהודעה זו.
    </p>
  </div>
</body>
</html>"""


@router.post("/send")
async def send_verification_code(current_user: dict = Depends(get_current_user)):
    """Send a 6-digit verification code to the user's email address."""
    if current_user.get("email_verified", False):
        return {"status": "already_verified"}

    db = get_db()
    now = datetime.now(timezone.utc)

    # Cooldown: check last_sent_at
    existing = await db.email_verifications.find_one({"user_id": current_user["id"]})
    if existing:
        last_sent = existing.get("last_sent_at")
        if last_sent:
            # Motor returns timezone-aware datetimes from MongoDB
            if last_sent.tzinfo is None:
                last_sent = last_sent.replace(tzinfo=timezone.utc)
            elapsed = (now - last_sent).total_seconds()
            if elapsed < COOLDOWN_SECONDS:
                remaining = int(COOLDOWN_SECONDS - elapsed)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={"message": f"יש להמתין עוד {remaining} שניות לפני שליחה חוזרת"}
                )

    # Generate code and store its hash only
    code = str(secrets.randbelow(10 ** 6)).zfill(6)
    code_hash = _hash_code(code)
    expires_at = now + timedelta(seconds=CODE_TTL_SECONDS)

    await db.email_verifications.update_one(
        {"user_id": current_user["id"]},
        {"$set": {
            "user_id": current_user["id"],
            "code_hash": code_hash,
            "expires_at": expires_at,
            "attempts": 0,
            "created_at": now,
            "last_sent_at": now,
        }},
        upsert=True,
    )

    # Send — never reveal the code in logs
    email_address = current_user["email"]
    html = _build_email_html(code, email_address)

    try:
        await send_email(email_address, "קוד האימות שלך ל-FocusTube", html)
    except EmailNotConfigured:
        logger.warning("Email verification requested but no email provider is configured.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "שירות האימות אינו זמין כרגע"}
        )
    except Exception as exc:
        logger.error("Failed to send verification email: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "שירות האימות אינו זמין כרגע"}
        )

    return {"status": "sent"}


@router.post("/confirm", response_model=UserResponse)
async def confirm_verification_code(req: VerifyCodeRequest, current_user: dict = Depends(get_current_user)):
    """Confirm the 6-digit code and mark the user as verified."""
    if current_user.get("email_verified", False):
        # Already verified — return current user object
        return UserResponse(
            id=current_user["id"],
            email=current_user["email"],
            display_name=current_user["display_name"],
            avatar_url=current_user.get("avatar_url"),
            created_at=current_user["created_at"],
            email_verified=True,
        )

    db = get_db()
    now = datetime.now(timezone.utc)

    record = await db.email_verifications.find_one({"user_id": current_user["id"]})
    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "לא נמצא קוד אימות. שלח קוד חדש."}
        )

    # Check expiry
    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        await db.email_verifications.delete_one({"user_id": current_user["id"]})
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "פג תוקף הקוד. שלח קוד חדש."}
        )

    # Increment attempts first (prevents time-of-check/time-of-use)
    attempts = record.get("attempts", 0) + 1
    if attempts > MAX_ATTEMPTS:
        await db.email_verifications.delete_one({"user_id": current_user["id"]})
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "חרגת ממספר הניסיונות המותר. שלח קוד חדש."}
        )

    await db.email_verifications.update_one(
        {"user_id": current_user["id"]},
        {"$set": {"attempts": attempts}}
    )

    # Constant-time comparison
    expected_hash = record["code_hash"]
    provided_hash = _hash_code(req.code.strip())
    if not hmac.compare_digest(expected_hash, provided_hash):
        remaining = MAX_ATTEMPTS - attempts
        if remaining <= 0:
            await db.email_verifications.delete_one({"user_id": current_user["id"]})
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"message": "קוד שגוי. חרגת ממספר הניסיונות המותר. שלח קוד חדש."}
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": f"קוד שגוי. נותרו {remaining} ניסיונות."}
        )

    # Success
    await db.users.update_one({"id": current_user["id"]}, {"$set": {"email_verified": True}})
    await db.email_verifications.delete_one({"user_id": current_user["id"]})

    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        display_name=current_user["display_name"],
        avatar_url=current_user.get("avatar_url"),
        created_at=current_user["created_at"],
        email_verified=True,
    )


# ---------------------------------------------------------------------------
# Pre-registration email verification (no JWT required)
# ---------------------------------------------------------------------------

@router.post("/pre-send")
async def pre_send_verification_code(req: PreSendRequest):
    """Send a 6-digit code to an email address before the user has registered.

    Uses the email address itself as the lookup key (no user_id yet).
    """
    db = get_db()
    now = datetime.now(timezone.utc)
    email_key = req.email.strip().lower()

    # Cooldown
    existing = await db.email_verifications.find_one({"pre_email": email_key})
    if existing:
        last_sent = existing.get("last_sent_at")
        if last_sent:
            if last_sent.tzinfo is None:
                last_sent = last_sent.replace(tzinfo=timezone.utc)
            elapsed = (now - last_sent).total_seconds()
            if elapsed < COOLDOWN_SECONDS:
                remaining = int(COOLDOWN_SECONDS - elapsed)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={"message": f"יש להמתין עוד {remaining} שניות לפני שליחה חוזרת"}
                )

    code = str(secrets.randbelow(10 ** 6)).zfill(6)
    code_hash = _hash_code(code)
    expires_at = now + timedelta(seconds=CODE_TTL_SECONDS)

    await db.email_verifications.update_one(
        {"pre_email": email_key},
        {"$set": {
            "pre_email": email_key,
            "code_hash": code_hash,
            "expires_at": expires_at,
            "attempts": 0,
            "pre_verified": False,
            "created_at": now,
            "last_sent_at": now,
        }},
        upsert=True,
    )

    html = _build_email_html(code, email_key)
    try:
        await send_email(email_key, "קוד האימות שלך ל-FocusTube", html)
    except EmailNotConfigured:
        logger.warning("Pre-registration email verification: no provider configured.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "שירות האימות אינו זמין כרגע"}
        )
    except Exception as exc:
        logger.error("Pre-registration email send failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "שירות האימות אינו זמין כרגע"}
        )

    return {"status": "sent"}


@router.post("/pre-confirm")
async def pre_confirm_verification_code(req: PreConfirmRequest):
    """Confirm the 6-digit code for a pre-registration flow.

    On success marks the record as pre_verified=True so that register()
    can pick it up and create the user with email_verified=True.
    """
    db = get_db()
    now = datetime.now(timezone.utc)
    email_key = req.email.strip().lower()

    record = await db.email_verifications.find_one({"pre_email": email_key})
    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "לא נמצא קוד אימות. שלח קוד חדש."}
        )

    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        await db.email_verifications.delete_one({"pre_email": email_key})
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "פג תוקף הקוד. שלח קוד חדש."}
        )

    attempts = record.get("attempts", 0) + 1
    if attempts > MAX_ATTEMPTS:
        await db.email_verifications.delete_one({"pre_email": email_key})
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "חרגת ממספר הניסיונות המותר. שלח קוד חדש."}
        )

    await db.email_verifications.update_one(
        {"pre_email": email_key},
        {"$set": {"attempts": attempts}}
    )

    expected_hash = record["code_hash"]
    provided_hash = _hash_code(req.code.strip())
    if not hmac.compare_digest(expected_hash, provided_hash):
        remaining = MAX_ATTEMPTS - attempts
        if remaining <= 0:
            await db.email_verifications.delete_one({"pre_email": email_key})
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"message": "קוד שגוי. חרגת ממספר הניסיונות המותר. שלח קוד חדש."}
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": f"קוד שגוי. נותרו {remaining} ניסיונות."}
        )

    # Mark as pre-verified — register() will consume this
    await db.email_verifications.update_one(
        {"pre_email": email_key},
        {"$set": {"pre_verified": True, "attempts": attempts}}
    )

    return {"status": "pre_verified"}
