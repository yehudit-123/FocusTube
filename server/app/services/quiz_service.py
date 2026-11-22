"""Shared session-scoped quiz data and PDF generation."""

from html import escape
from io import BytesIO
from pathlib import Path

from bidi.algorithm import get_display
from fastapi import HTTPException
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


FONT_DIR_CANDIDATES = (
    Path("/usr/share/fonts/truetype/dejavu"),
    Path("/usr/share/fonts/dejavu"),
)
VIDEO_REMOVED_MESSAGE = "הסרטון הוסר"
FONT_REGULAR = "FocusTubeDejaVu"
FONT_BOLD = "FocusTubeDejaVuBold"


def flatten_questions(video: dict) -> list[dict]:
    questions = []
    for segment in video.get("segments", []):
        for question_index, question in enumerate(segment.get("questions", [])):
            questions.append({
                "segment_index": segment["index"],
                "question_index": question_index,
                "question": question["question"],
                "options": question["options"],
                "correct_index": question["correct_index"],
                "explanation": question.get("explanation", ""),
            })
    return questions


async def load_session_video(db, user_id: str, session_id: str, video_id: str | None = None):
    session = await db.sessions.find_one({"id": session_id, "user_id": user_id})
    if not session:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})
    # The video was deleted for everyone (its content link may be gone too).
    if session.get("video_removed"):
        raise HTTPException(status_code=404, detail={"message": VIDEO_REMOVED_MESSAGE})

    content_id = session.get("content_id", "")
    if content_id.startswith("lib-"):
        session_video_id = content_id[4:]
    else:
        content = await db.content.find_one({"id": content_id, "user_id": user_id})
        if not content:
            raise HTTPException(status_code=404, detail={"message": "לא נמצא"})
        session_video_id = content.get("video_id")

    if video_id is not None and session_video_id != video_id:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})

    video = await db.videos.find_one({"id": session_video_id})
    if not video:
        raise HTTPException(status_code=404, detail={"message": VIDEO_REMOVED_MESSAGE})
    return session, video


def _register_fonts() -> None:
    if FONT_REGULAR in pdfmetrics.getRegisteredFontNames():
        return
    font_dir = next((path for path in FONT_DIR_CANDIDATES if (path / "DejaVuSans.ttf").exists()), None)
    if font_dir is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "גופן PDF אינו זמין בשרת. יש להפעיל מחדש את השרת אחרי עדכון תמונת Docker"},
        )
    pdfmetrics.registerFont(TTFont(FONT_REGULAR, str(font_dir / "DejaVuSans.ttf")))
    pdfmetrics.registerFont(TTFont(FONT_BOLD, str(font_dir / "DejaVuSans-Bold.ttf")))


def _rtl(value: str) -> str:
    return escape(get_display(str(value), base_dir="R"))


def create_quiz_pdf(video: dict, questions: list[dict]) -> bytes:
    _register_fonts()
    output = BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=48,
        leftMargin=48,
        topMargin=48,
        bottomMargin=48,
        title=video.get("title", "מבחן"),
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "QuizTitle", parent=styles["Title"], fontName=FONT_BOLD,
        fontSize=19, leading=27, alignment=TA_RIGHT, textColor=colors.HexColor("#172554"),
    )
    question_style = ParagraphStyle(
        "QuizQuestion", parent=styles["Normal"], fontName=FONT_BOLD,
        fontSize=12, leading=19, alignment=TA_RIGHT, spaceAfter=7,
    )
    option_style = ParagraphStyle(
        "QuizOption", parent=styles["Normal"], fontName=FONT_REGULAR,
        fontSize=10.5, leading=17, alignment=TA_RIGHT, rightIndent=14, spaceAfter=4,
    )
    answer_style = ParagraphStyle(
        "QuizAnswer", parent=option_style, spaceAfter=9,
    )

    story = [
        Paragraph(_rtl(video.get("title", "מבחן")), title_style),
        Spacer(1, 20),
    ]
    for number, question in enumerate(questions, start=1):
        question_content = [Paragraph(_rtl(f"{number}. {question['question']}"), question_style)]
        for option_index, option in enumerate(question["options"]):
            question_content.append(Paragraph(_rtl(f"{option_index + 1}. {option}"), option_style))
        question_card = Table(
            [[question_content]],
            colWidths=[499],
            style=TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EFF6FF")),
                ("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#93C5FD")),
                ("TOPPADDING", (0, 0), (-1, -1), 12),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
                ("LEFTPADDING", (0, 0), (-1, -1), 14),
                ("RIGHTPADDING", (0, 0), (-1, -1), 14),
            ]),
        )
        story.append(KeepTogether([question_card, Spacer(1, 14)]))

    story.extend([
        PageBreak(),
        Paragraph(_rtl("מפתח תשובות"), title_style),
        Spacer(1, 20),
    ])
    for number, question in enumerate(questions, start=1):
        correct_option = question["options"][question["correct_index"]]
        story.append(Paragraph(_rtl(f"{number}. {question['question']}"), question_style))
        story.append(Paragraph(_rtl(f"תשובה נכונה: {correct_option}"), answer_style))

    document.build(story)
    return output.getvalue()
