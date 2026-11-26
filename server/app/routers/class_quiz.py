"""The end-of-session options (exam on all the questions, PDF, email) for a video of a
teacher class, for the teacher who owns the class. Same helpers as routers/quiz.py, but
without a session: the exam is practice only and nothing about it is saved.

Only the owner of a teacher class gets a video of that class, with the answers. Everyone
else (students, members, other teachers, a student group, a video not in the class) gets
404, as if the class or the video did not exist.
"""

import math
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pymongo.errors import DuplicateKeyError

from server.app.database import get_db
from server.app.routers.quiz import QuizSubmissionRequest
from server.app.services.auth_service import get_current_user
from server.app.services.quiz_service import (
    VIDEO_REMOVED_MESSAGE,
    create_quiz_pdf,
    email_quiz_pdf,
    flatten_questions,
    quiz_results,
    require_verified_email,
)

router = APIRouter(prefix="/api/classes", tags=["class quizzes"])

NOT_FOUND = {"message": "לא נמצא"}
EMAIL_COOLDOWN = timedelta(seconds=60)  # one quiz email per teacher per minute


async def load_teacher_class_video(db, user_id: str, class_id: str, content_id: str):
    """The video of `content_id` in `class_id` and its questions (with the answers), if the
    user owns that teacher class and the video is ready with questions; otherwise 404."""
    class_doc = await db.classes.find_one({"id": class_id, "owner_id": user_id})
    if (
        not class_doc
        or class_doc.get("role") != "teacher"
        or content_id not in class_doc.get("content_ids", [])
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)

    # Same ids as when the video was added: a library id, or the owner's own content link.
    if content_id.startswith("lib-"):
        video_id = content_id[4:]
    else:
        content = await db.content.find_one({"id": content_id, "user_id": user_id})
        if not content:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
        video_id = content["video_id"]

    video = await db.videos.find_one({"id": video_id})
    if not video:  # deleted
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail={"message": VIDEO_REMOVED_MESSAGE})
    questions = flatten_questions(video) if video.get("status") == "ready" else []
    if not questions:  # processing, queued or failed
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail={"message": "לא נמצאו שאלות עבור הסרטון"})
    return video, questions


@router.get("/{class_id}/videos/{content_id}/quiz")
async def get_class_video_quiz(class_id: str, content_id: str, current_user: dict = Depends(get_current_user)):
    video, questions = await load_teacher_class_video(get_db(), current_user["id"], class_id, content_id)
    return {
        "video_title": video.get("title", ""),
        "questions": [{"question": q["question"], "options": q["options"]} for q in questions],
    }


@router.post("/{class_id}/videos/{content_id}/quiz/submit")
async def submit_class_video_quiz(
    class_id: str,
    content_id: str,
    req: QuizSubmissionRequest,
    current_user: dict = Depends(get_current_user),
):
    """Practice only: scored and returned, never saved (can be taken again)."""
    _, questions = await load_teacher_class_video(get_db(), current_user["id"], class_id, content_id)
    return quiz_results(questions, req.answers)


@router.get("/{class_id}/videos/{content_id}/quiz/pdf")
async def download_class_video_quiz_pdf(class_id: str, content_id: str, current_user: dict = Depends(get_current_user)):
    video, questions = await load_teacher_class_video(get_db(), current_user["id"], class_id, content_id)
    try:
        pdf = create_quiz_pdf(video, questions)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail={"message": "יצירת קובץ ה-PDF נכשלה בשרת"}) from exc
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="focustube-quiz.pdf"'},
    )


async def _claim_email_slot(db, user_id: str) -> None:
    """One quiz email per teacher per EMAIL_COOLDOWN; 429 with the seconds left otherwise."""
    now = datetime.now(timezone.utc)
    entry = {"sent_at": now, "expires_at": now + EMAIL_COOLDOWN}
    renewed = await db.quiz_email_limits.update_one(
        {"_id": user_id, "sent_at": {"$lte": now - EMAIL_COOLDOWN}}, {"$set": entry}
    )
    if renewed.matched_count:
        return
    try:
        await db.quiz_email_limits.insert_one({"_id": user_id, **entry})
        return
    except DuplicateKeyError:
        pass
    existing = await db.quiz_email_limits.find_one({"_id": user_id}) or {}
    sent_at = existing.get("sent_at", now)
    if sent_at.tzinfo is None:
        sent_at = sent_at.replace(tzinfo=timezone.utc)
    remaining = max(1, math.ceil((sent_at + EMAIL_COOLDOWN - now).total_seconds()))
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail={"message": f"יש להמתין עוד {remaining} שניות לפני שליחה חוזרת"},
    )


@router.post("/{class_id}/videos/{content_id}/quiz/email")
async def email_class_video_quiz_pdf(class_id: str, content_id: str, current_user: dict = Depends(get_current_user)):
    """The PDF to the teacher's own verified address."""
    require_verified_email(current_user)
    db = get_db()
    video, questions = await load_teacher_class_video(db, current_user["id"], class_id, content_id)
    pdf = create_quiz_pdf(video, questions)
    await _claim_email_slot(db, current_user["id"])
    try:
        await email_quiz_pdf(current_user, video, pdf)
    except HTTPException:
        await db.quiz_email_limits.delete_one({"_id": current_user["id"]})  # a failed send does not count
        raise
    return {"message": "המבחן נשלח לכתובת הדוא״ל שלך"}
