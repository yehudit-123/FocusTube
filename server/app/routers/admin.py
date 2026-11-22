"""Admin-only endpoints. Admin = email listed in ADMIN_EMAILS AND verified (auth_service.is_admin).

DELETE /api/admin/videos/{video_id} — delete any shared video, whatever its status.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from server.app.database import get_db
from server.app.services import video_queue
from server.app.services.auth_service import get_current_user, is_admin

router = APIRouter(prefix="/api/admin", tags=["admin"])

ADMIN_ONLY_MESSAGE = "פעולה זו מותרת למנהלים בלבד"


@router.delete("/videos/{video_id}")
async def admin_delete_video(video_id: str, current_user: dict = Depends(get_current_user)):
    """Remove the video for everyone: the shared record, every user's link to it and its
    class entries. Sessions are kept (marked video_removed). No tombstone is written, so
    adding the video again is a first creation with a new id."""
    if not is_admin(current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"message": ADMIN_ONLY_MESSAGE})

    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    video = await db.videos.find_one({"id": video_id})
    if not video:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})
    youtube_id = video["youtube_id"]

    # Every id that may refer to this video: its library id and all users' content links.
    link_ids = [c["id"] async for c in db.content.find({"video_id": video_id}, {"id": 1})]
    refs = [f"lib-{video_id}"] + link_ids

    # 1. Sessions are kept (scores stay); mark them so they show "הסרטון הוסר".
    await db.sessions.update_many(
        {"$or": [{"youtube_id": youtube_id}, {"content_id": {"$in": refs}}]},
        {"$set": {"video_removed": True}},
    )
    # 2. The shared record, then every user's link and every class entry.
    await db.videos.delete_one({"id": video_id})
    await db.content.delete_many({"video_id": video_id})
    await db.classes.update_many(
        {"$or": [{"content_ids": {"$in": refs}}, {"removed_content_ids": {"$in": refs}}]},
        {"$pull": {"content_ids": {"$in": refs}, "removed_content_ids": {"$in": refs}}},
    )
    # 3. No tombstone: drop a faulty-video one if it exists, so a re-add starts fresh.
    await db.deleted_videos.delete_many({"youtube_id": youtube_id})
    # 4. Free its processing slot (no quota refund) and start the payer's next queued video.
    await video_queue.release_after_admin_delete(db, video)

    return {"message": "הסרטון נמחק לכל המשתמשים"}
