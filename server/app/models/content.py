"""Content models and schemas (User <-> Video link)."""

from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
from server.app.models.video import VideoResponseModel


class AddContentRequest(BaseModel):
    url_or_id: str = Field(..., description="YouTube URL or video ID")


class ContentItemResponse(BaseModel):
    id: str
    user_id: Optional[str] = None
    video_id: str
    video: VideoResponseModel
    created_at: datetime
    already_exists: bool = False


class LibraryPageResponse(BaseModel):
    """One page of the main library (GET /api/content/library)."""
    items: List[ContentItemResponse]
    total: int
    page: int
    page_size: int
