"""Configuration management for FocusTube backend.
Reads configuration from environment variables with sensible defaults.
"""

import os
from typing import Literal
from pydantic import field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    MONGO_URL: str = "mongodb://mongo:27017/FocusTube"
    SECRET_JWT: str = ""
    GOOGLE_CLIENT_ID: str = ""
    GEMINI_MODEL: str = "gemini-3.8-flash"
    JWT_EXPIRATION_SECONDS: int = 86400  # 24 hours
    # "studio" = Gemini Developer API with GEMINI_API_KEY; "vertex" = Vertex AI with
    # application default credentials (no API key).
    GEMINI_BACKEND: Literal["studio", "vertex"] = "studio"
    GOOGLE_CLOUD_PROJECT: str = ""
    GOOGLE_CLOUD_LOCATION: str = "global"

    # Email / SMTP (all optional — app works fine when empty)
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = ""
    RESEND_API_KEY: str = ""

    # Public URL of the client app, used to build links in emails (no trailing slash).
    APP_BASE_URL: str = "http://localhost:3000"

    @field_validator("APP_BASE_URL", mode="before")
    @classmethod
    def _normalize_app_base_url(cls, value):
        if isinstance(value, str):
            return value.strip().rstrip("/") or "http://localhost:3000"
        return value

    # Comma-separated admin addresses (one or several); empty means nobody is an admin.
    ADMIN_EMAILS: str = ""

    @property
    def admin_emails(self) -> frozenset:
        """ADMIN_EMAILS as a set of trimmed, lowercased addresses."""
        return frozenset(e.strip().lower() for e in self.ADMIN_EMAILS.split(",") if e.strip())

    # Per-user quota for processing NEW videos (admins are exempt).
    VIDEO_QUOTA_HOURS: float = 4            # users with a verified email
    VIDEO_QUOTA_HOURS_UNVERIFIED: float = 2
    VIDEO_QUOTA_WINDOW_HOURS: float = 24    # fixed window from the first charge
    MAX_QUEUED_PER_USER: int = 10
    # Shown in the quota and queue messages, so users know who to write to.
    CONTACT_EMAIL: str = "focustube.web@gmail.com"
    # Optional: YouTube Data API v3 key, to know a video's duration (and live status) at add time.
    YOUTUBE_API_KEY: str = ""

    @field_validator("GEMINI_BACKEND", mode="before")
    @classmethod
    def _normalize_backend(cls, value):
        return (value.strip().lower() or "studio") if isinstance(value, str) else value

    @property
    def gemini_api_key(self) -> str:
        """Dynamically read GEMINI_API_KEY from environment to support runtime changes."""
        return os.environ.get("GEMINI_API_KEY", "").strip()

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        extra = "ignore"


settings = Settings()
# In production (Cloud Run) a missing or weak signing secret must stop the server,
# instead of silently signing tokens with a known value.
if os.getenv("APP_ENV") == "production" and len(settings.SECRET_JWT) < 32:
    raise RuntimeError("SECRET_JWT must be set to a strong random value (32+ characters)")