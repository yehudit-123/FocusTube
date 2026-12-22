"""FocusTube Backend API - FastAPI Application Entry Point.
Provides RESTful APIs for video transcription, concentration monitoring, question generation, and classrooms.
"""

import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

from server.app.config import settings
from server.app.database import connect_db, close_db, get_db
from server.app.services.video_lookup import recover_stuck_videos
from server.app.services import video_queue
from server.app.routers import auth, users, content, videos, sessions, classes
from server.app.routers import verify
from server.app.routers import password_reset
from server.app.routers import quiz
from server.app.routers import class_quiz
from server.app.routers import admin

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("FocusTube")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Check GEMINI_API_KEY on startup
    if settings.GEMINI_BACKEND == "vertex":
        logger.info(
            f"Gemini backend=vertex, project={settings.GOOGLE_CLOUD_PROJECT or '(from default credentials)'}, "
            f"location={settings.GOOGLE_CLOUD_LOCATION}, model={settings.GEMINI_MODEL}"
        )
    elif not settings.gemini_api_key:
        logger.warning("WARNING: GEMINI_API_KEY is empty or not configured. AI question generation will be disabled until a valid key is provided.")
    else:
        logger.info("GEMINI_API_KEY is configured.")

    await connect_db()
    # Videos left in 'processing' by a stopped instance are released on startup too.
    await recover_stuck_videos(get_db())
    # Queued videos survive a restart: start each user's oldest ones while a slot is free.
    if get_db() is not None:
        try:
            await video_queue.resume_all(get_db())
        except Exception as e:
            logger.warning(f"Resuming queued videos failed: {type(e).__name__}")
    yield
    await close_db()


app = FastAPI(
    title="FocusTube API",
    description="Backend service for FocusTube attention-monitoring learning environment",
    version="1.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=[ "https://focustube.hopto.org",
        "http://localhost:5173",
        "http://localhost:3000",], 
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Formats validation errors cleanly with status 422 as required."""
    # Drop "input" (may hold a password) and "ctx" (holds a non-JSON ValueError that made this crash with 500).
    errors = [{k: v for k, v in e.items() if k not in ("input", "ctx")} for e in exc.errors()]
    msg = "שגיאה בנתונים שהוזנו: " + ", ".join(e.get("msg", "") for e in errors)
    return JSONResponse(
        status_code=422,
        content={"message": msg, "details": errors}
    )


@app.get("/health", tags=["system"])
async def health_check():
    """Health check endpoint. Always returns 200 with status ok even if GEMINI_API_KEY is missing."""
    return {"status": "ok"}


# Include API Routers
app.include_router(auth.router)
app.include_router(verify.router)
app.include_router(password_reset.router)
app.include_router(quiz.router)
app.include_router(users.router)
app.include_router(content.router)
app.include_router(videos.router)
app.include_router(sessions.router)
app.include_router(classes.router)
app.include_router(class_quiz.router)
app.include_router(admin.router)
