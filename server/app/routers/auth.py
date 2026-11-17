"""Authentication endpoints."""

import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, status, Response
from server.app.database import get_db
from server.app.models.user import RegisterRequest, LoginRequest, LoginResponse, UserResponse
from server.app.services.auth_service import hash_password, verify_password, create_access_token
from server.app.services import login_lockout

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
    token = create_access_token({"sub": user["id"], "email": email_clean})
    return LoginResponse(
        access_token=token,
        token_type="bearer",
        expires_in=86400
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout():
    # Client drops the token. Stateless JWT logout.
    return Response(status_code=status.HTTP_204_NO_CONTENT)
