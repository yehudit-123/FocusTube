"""Session-scoped quiz endpoints."""

from html import escape
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, field_validator
from fastapi.responses import Response

from server.app.database import get_db
from server.app.services.auth_service import get_current_user
from server.app.services.email_service import EmailNotConfigured, send_email
from server.app.services.quiz_service import create_quiz_pdf, flatten_questions, load_session_video

router = APIRouter(prefix="/api/videos", tags=["quizzes"])


class QuizSubmissionRequest(BaseModel):
    answers: List[int]

    @field_validator("answers")
    @classmethod
    def validate_answer_indices(cls, answers):
        if any(answer < 0 or answer > 3 for answer in answers):
            raise ValueError("Answer indices must be between 0 and 3")
        return answers


@router.get("/{video_id}/quiz")
async def get_video_quiz(
    video_id: str,
    session_id: str = Query(...),
    current_user: dict = Depends(get_current_user),
):
    db = get_db()
    session, video = await load_session_video(db, current_user["id"], session_id, video_id)
    if session.get("quiz_submitted"):
        raise HTTPException(status_code=409, detail={"message": "המבחן כבר הוגש"})

    questions = flatten_questions(video)
    if not questions:
        raise HTTPException(status_code=404, detail={"message": "לא נמצאו שאלות עבור הסרטון"})
    return {
        "video_title": video.get("title", ""),
        "questions": [
            {
                "question": question["question"],
                "options": question["options"],
            }
            for question in questions
        ],
    }


@router.post("/{video_id}/quiz/submit")
async def submit_video_quiz(
    video_id: str,
    req: QuizSubmissionRequest,
    session_id: str = Query(...),
    current_user: dict = Depends(get_current_user),
):
    db = get_db()
    session, video = await load_session_video(db, current_user["id"], session_id, video_id)
    if session.get("quiz_submitted"):
        raise HTTPException(status_code=409, detail={"message": "המבחן כבר הוגש"})

    questions = flatten_questions(video)
    if not questions:
        raise HTTPException(status_code=404, detail={"message": "לא נמצאו שאלות עבור הסרטון"})
    if len(req.answers) != len(questions):
        raise HTTPException(status_code=422, detail={"message": "יש לבחור תשובה לכל השאלות"})

    results = [
        {
            "question": question["question"],
            "options": question["options"],
            "selected_index": selected_index,
            "correct_index": question["correct_index"],
            "is_correct": selected_index == question["correct_index"],
        }
        for question, selected_index in zip(questions, req.answers)
    ]
    correct_count = sum(result["is_correct"] for result in results)
    updated = await db.sessions.update_one(
        {
            "id": session_id,
            "user_id": current_user["id"],
            "quiz_submitted": {"$ne": True},
        },
        {"$set": {"quiz_submitted": True}},
    )
    if not updated.modified_count:
        raise HTTPException(status_code=409, detail={"message": "המבחן כבר הוגש"})

    return {
        "score": correct_count,
        "total": len(questions),
        "results": results,
    }


async def _load_pdf(video_id: str, session_id: str, user_id: str):
    db = get_db()
    _, video = await load_session_video(db, user_id, session_id, video_id)
    questions = flatten_questions(video)
    if not questions:
        raise HTTPException(status_code=404, detail={"message": "לא נמצאו שאלות עבור הסרטון"})
    return video, questions, create_quiz_pdf(video, questions)


@router.get("/{video_id}/quiz/pdf")
async def download_video_quiz_pdf(
    video_id: str,
    session_id: str = Query(...),
    current_user: dict = Depends(get_current_user),
):
    try:
        _, _, pdf = await _load_pdf(video_id, session_id, current_user["id"])
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={"message": "יצירת קובץ ה-PDF נכשלה בשרת"},
        ) from exc
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="focustube-quiz.pdf"'},
    )


@router.post("/{video_id}/quiz/email")
async def email_video_quiz_pdf(
    video_id: str,
    session_id: str = Query(...),
    current_user: dict = Depends(get_current_user),
):
    if current_user.get("email_verified") is not True:
        raise HTTPException(
            status_code=403,
            detail={"message": "המייל שלך לא מאומת, האם תרצה להוריד את הקובץ?"},
        )

    video, _, pdf = await _load_pdf(video_id, session_id, current_user["id"])
    title = escape(video.get("title", "הסרטון"))
    html = (
        '<div dir="rtl" style="font-family:Arial,sans-serif">'
        f"<p>מצורף מבחן עבור הסרטון <strong>{title}</strong>.</p>"
        "</div>"
    )
    try:
        await send_email(
            current_user["email"],
            "המבחן שלך מ-FocusTube",
            html,
            attachments=[("focustube-quiz.pdf", pdf, "application/pdf")],
        )
    except EmailNotConfigured as exc:
        raise HTTPException(status_code=503, detail={"message": "שירות הדוא״ל אינו זמין כרגע"}) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail={"message": "שליחת המבחן נכשלה, ניתן לנסות שוב"}) from exc

    return {"message": "המבחן נשלח לכתובת הדוא״ל שלך"}
