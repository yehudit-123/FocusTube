"""User profile endpoints."""

import base64
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status, UploadFile, File
from server.app.database import get_db
from server.app.services.email_service import send_email_best_effort
from server.app.services.notification_emails import build_account_deleted_email
from server.app.models.user import UserResponse, UpdateUserRequest, ChangePasswordRequest, LoginResponse
from server.app.services.auth_service import (
    BUMP_TOKEN_VERSION,
    get_current_user,
    hash_password,
    login_response,
    token_version,
    verify_password,
)
from server.app.services import video_queue, video_quota

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/me/quota")
async def get_my_video_quota(current_user: dict = Depends(get_current_user)):
    """Quota for processing new videos: {limit_seconds, used_seconds, remaining_seconds,
    window_resets_at (UTC ISO or null before the first charge), exempt}."""
    status_ = await video_quota.quota_status(get_db(), current_user)
    status_["window_resets_at"] = video_quota.iso_utc(status_["window_resets_at"])
    return status_

AVATAR_MAX_BYTES = 20 * 1024 * 1024  # 20 MB
AVATAR_ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}


@router.get("/me", response_model=UserResponse)
async def get_my_profile(current_user: dict = Depends(get_current_user)):
    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        display_name=current_user["display_name"],
        avatar_url=current_user.get("avatar_url"),
        created_at=current_user["created_at"],
        email_verified=current_user.get("email_verified", False),
        has_password=bool(current_user.get("password_hash")),
    )


@router.patch("/me", response_model=UserResponse)
async def update_my_profile(req: UpdateUserRequest, current_user: dict = Depends(get_current_user)):
    db = get_db()
    update_data = {}
    if req.display_name:
        update_data["display_name"] = req.display_name.strip()

    if update_data:
        await db.users.update_one({"id": current_user["id"]}, {"$set": update_data})
        current_user.update(update_data)

    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        display_name=current_user["display_name"],
        avatar_url=current_user.get("avatar_url"),
        created_at=current_user["created_at"],
        email_verified=current_user.get("email_verified", False),
        has_password=bool(current_user.get("password_hash")),
    )


@router.post("/me/avatar", response_model=UserResponse)
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user)
):
    if file.content_type not in AVATAR_ALLOWED_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "סוג קובץ לא נתמך. יש להעלות תמונה מסוג JPEG, PNG, WebP או GIF."}
        )

    contents = await file.read()
    if len(contents) > AVATAR_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"message": "התמונה גדולה מדי. הגודל המרבי הוא 20MB."}
        )

    b64 = base64.b64encode(contents).decode("utf-8")
    avatar_url = f"data:{file.content_type};base64,{b64}"

    db = get_db()
    await db.users.update_one({"id": current_user["id"]}, {"$set": {"avatar_url": avatar_url}})
    current_user["avatar_url"] = avatar_url

    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        display_name=current_user["display_name"],
        avatar_url=avatar_url,
        created_at=current_user["created_at"],
        email_verified=current_user.get("email_verified", False),
        has_password=bool(current_user.get("password_hash")),
    )


@router.delete("/me/avatar", response_model=UserResponse)
async def delete_avatar(current_user: dict = Depends(get_current_user)):
    db = get_db()
    await db.users.update_one({"id": current_user["id"]}, {"$unset": {"avatar_url": ""}})
    current_user.pop("avatar_url", None)

    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        display_name=current_user["display_name"],
        avatar_url=None,
        created_at=current_user["created_at"],
        email_verified=current_user.get("email_verified", False),
        has_password=bool(current_user.get("password_hash")),
    )


VERIFIED_PASSWORD_CHANGE_MESSAGE = "בחשבון עם אימייל מאומת, שינוי הסיסמה מתבצע באמצעות קישור לאיפוס שנשלח לאימייל"


async def _unverified_user_only(current_user: dict = Depends(get_current_user)) -> dict:
    # A dependency, so verified users get 403 even before the request body is validated.
    if current_user.get("email_verified") is True:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": VERIFIED_PASSWORD_CHANGE_MESSAGE},
        )
    return current_user


@router.post("/me/change-password", response_model=LoginResponse)
async def change_password(req: ChangePasswordRequest, current_user: dict = Depends(_unverified_user_only)):
    db = get_db()
    current_password_hash = current_user.get("password_hash")
    if current_password_hash and not verify_password(req.current_password or "", current_password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "הסיסמה הנוכחית שהוזנה אינה נכונה"}
        )

    new_hash = hash_password(req.new_password)
    # Also sets a first password (no current one). Every existing token is revoked, so this
    # device gets a fresh one at the new version.
    await db.users.update_one(
        {"id": current_user["id"]},
        {"$set": {"password_hash": new_hash}, **BUMP_TOKEN_VERSION},
    )
    return login_response(current_user, token_version(current_user) + 1)


@router.delete("/me")
async def delete_my_account(background_tasks: BackgroundTasks, current_user: dict = Depends(get_current_user)):
    db = get_db()
    user_id = current_user["id"]
    # Captured before the data is deleted; the email is only sent to verified addresses.
    email = current_user.get("email")
    display_name = current_user.get("display_name")
    was_verified = current_user.get("email_verified", False) is True

    # Delete user's data across collections
    await db.users.delete_one({"id": user_id})
    await db.content.delete_many({"user_id": user_id})
    await db.sessions.delete_many({"user_id": user_id})
    await db.classes.delete_many({"owner_id": user_id})
    await db.classes.update_many({}, {"$pull": {"member_ids": user_id}})
    # Video quota and processing queue: drop the documents, cancel queued videos.
    await video_queue.cleanup_for_deleted_user(db, user_id)

    if was_verified and email:
        subject, html = build_account_deleted_email(display_name, email)
        background_tasks.add_task(send_email_best_effort, email, subject, html)

    return {"message": "החשבון וכל הנתונים המשויכים נמחקו לצמיתות"}
