"""Video models and schemas."""

from pydantic import BaseModel, Field, model_validator
from typing import List, Optional
from datetime import datetime


class QuestionModel(BaseModel):
    question: str
    options: List[str] = Field(..., min_items=4, max_items=4)
    correct_index: int = Field(..., ge=0, le=3)
    explanation: str


class VideoSegmentModel(BaseModel):
    index: int
    start_seconds: float
    end_seconds: float
    title: str = ""
    summary: str = ""
    text: str = ""
    questions: List[QuestionModel] = []


class VideoModel(BaseModel):
    id: str
    youtube_id: str
    title: str
    duration_seconds: float
    categories: List[str] = ["אחר"]
    segments: List[VideoSegmentModel] = []
    status: str = "processing"  # "ready" | "processing" | "queued" | "questions_failed"
    failure_reason: Optional[str] = None  # "no_api_key" | "invalid_api_key" | "gemini_unavailable" | "gemini_quota_exceeded" | "no_transcript" | "invalid_ai_response" | "quota_exceeded" | "video_too_long" | "queue_cancelled"
    failure_message: Optional[str] = None  # Hebrew text for quota failures (with the numbers)
    processed_at: Optional[datetime] = None
    created_at: datetime
    last_retry_at: Optional[datetime] = None


class QuestionResponseModel(BaseModel):
    question: str
    options: List[str]
    question_index: int


class VideoSegmentResponseModel(BaseModel):
    index: int
    start_seconds: float
    end_seconds: float
    title: str = ""
    summary: str = ""
    text: str = ""
    questions: List[QuestionResponseModel] = []


class VideoResponseModel(VideoModel):
    segments: List[VideoSegmentResponseModel] = []

    @model_validator(mode="before")
    @classmethod
    def remove_answer_data(cls, value):
        if isinstance(value, BaseModel):
            value = value.model_dump()
        else:
            value = dict(value)

        for segment in value.get("segments", []):
            for index, question in enumerate(segment.get("questions", [])):
                question["question_index"] = index
                question.pop("correct_index", None)
                question.pop("explanation", None)
        return value


class VideoSummaryResponse(BaseModel):
    id: str
    youtube_id: str
    title: str
    duration_seconds: float
    categories: List[str]
    status: str
    failure_reason: Optional[str] = None
    created_at: datetime
