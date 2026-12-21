"""Authentication endpoints."""

import uuid
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status, Response
from fastapi.security import HTTPAuthorizationCredentials
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from starlette.concurrency import run_in_threadpool
from server.app.config import settings
from server.app.database import get_db
from server.app.models.user import (
    RegisterRequest,
    LoginRequest,
    GoogleLoginRequest,
    LoginResponse,
    UserResponse,
)
from server.app.services.auth_service import (
    BUMP_TOKEN_VERSION,
    hash_password,
    login_response,
    security_bearer,
    user_from_token_or_none,
    verify_password,
)
from server.app.services import login_lockout
from server.app.services.email_service import send_email_best_effort
from server.app.services.notification_emails import build_welcome_email

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=UserResponse)
async def register(req: RegisterRequest):
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    email_clean = req.email.strip().lower()
    existing = await db.users.find_one({"email": email_clean})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"message": "כתובת האימייל כבר קיימת במערכת"}
        )

    user_id = str(uuid.uuid4())
    hashed_pwd = hash_password(req.password)
    now = datetime.now(timezone.utc)

    user_doc = {
        "id": user_id,
        "email": email_clean,
        "password_hash": hashed_pwd,
        "display_name": req.display_name.strip(),
        "created_at": now,
        "email_verified": False,
    }

    await db.users.insert_one(user_doc)

    return UserResponse(
        id=user_id,
        email=email_clean,
        display_name=req.display_name.strip(),
        created_at=now,
        email_verified=False,
        has_password=True,
    )


@router.post("/login", response_model=LoginResponse)
async def login(req: LoginRequest):
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    email_clean = req.email.strip().lower()

    # While locked, even the correct password is rejected.
    minutes_left = await login_lockout.locked_minutes_left(db, email_clean)
    if minutes_left is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"message": login_lockout.locked_message(minutes_left)}
        )

    user = await db.users.find_one({"email": email_clean})
    if not user or not verify_password(req.password, user.get("password_hash", "")):
        # Counted for unknown emails too, so the answer does not reveal registration.
        failures = await login_lockout.register_failure(db, email_clean)
        if failures >= login_lockout.MAX_FAILED_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={"message": login_lockout.LOCKED_NOW_MESSAGE}
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": login_lockout.failure_message(failures)}
        )

    await login_lockout.reset(db, email_clean)
    return login_response(user)


@router.post("/google", response_model=LoginResponse)
async def google_login(req: GoogleLoginRequest, background_tasks: BackgroundTasks):
    if not settings.GOOGLE_CLIENT_ID.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "הכניסה עם Google אינה זמינה"},
        )

    try:
        token_info = await run_in_threadpool(
            id_token.verify_oauth2_token,
            req.credential,
            GoogleRequest(),
            settings.GOOGLE_CLIENT_ID,
        )
    except (ValueError, GoogleAuthError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": "ההתחברות עם Google נכשלה, נסי שוב"},
        )

    email = token_info.get("email")
    if token_info.get("email_verified") is not True or not isinstance(email, str) or not email.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": "כתובת האימייל בחשבון Google אינה מאומתת"},
        )

    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    email_clean = email.strip().lower()
    user = await db.users.find_one({"email": email_clean})
    send_welcome = False
    if user:
        if not user.get("email_verified", False):
            # The filter makes only the request that actually flips the flag send the welcome email.
            result = await db.users.update_one(
                {"id": user["id"], "email_verified": {"$ne": True}},
                {"$set": {"email_verified": True}},
            )
            send_welcome = getattr(result, "modified_count", 0) == 1
    else:
        user_id = str(uuid.uuid4())
        display_name = token_info.get("name")
        if not isinstance(display_name, str) or not display_name.strip():
            display_name = email_clean.split("@", 1)[0]
        user = {
            "id": user_id,
            "email": email_clean,
            "password_hash": None,
            "display_name": display_name.strip(),
            "created_at": datetime.now(timezone.utc),
            "email_verified": True,
        }
        await db.users.insert_one(user)
        send_welcome = True

    if send_welcome:
        subject, html = build_welcome_email(user.get("display_name"), email_clean)
        background_tasks.add_task(send_email_best_effort, email_clean, subject, html)

    return login_response(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)):
    # Revokes every token of the user (all devices). An expired, invalid or already revoked
    # token has nothing left to revoke, so logout still succeeds; the client drops the token.
    user = await user_from_token_or_none(credentials)
    if user:
        await get_db().users.update_one({"id": user["id"]}, BUMP_TOKEN_VERSION)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
