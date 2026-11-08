"""Classroom models and schemas."""

from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
from datetime import datetime


class CreateClassRequest(BaseModel):
    name: str = Field(..., min_length=2)
    category: str = "אחר"
    role: str = Field(..., pattern="^(student|teacher)$")
    authorized_students: List[EmailStr] = []


class UpdateClassRequest(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    authorized_students: Optional[List[EmailStr]] = None


class JoinClassRequest(BaseModel):
    join_code: str
    confirmed_privacy: bool = True


class AddVideoToClassRequest(BaseModel):
    content_id: str


class StudentMetric(BaseModel):
    user_id: str
    display_name: str
    email: str
    sessions_count: int
    total_watch_time_seconds: float
    average_concentration: float
    pauses_count: int
    correct_answers_count: int
    wrong_answers_count: int
    timeline_readings: List[dict] = []  # timestamp, score


class VideoStudentMetric(BaseModel):
    """One student's aggregated viewing data for one class video (sessions with readings only)."""
    user_id: str
    sessions_count: int
    total_watch_time_seconds: float
    average_concentration: float
    pauses_count: int
    correct_answers_count: int
    wrong_answers_count: int
    timeline_readings: List[dict] = []  # sampled from the latest session: position_seconds, score


class VideoMetrics(BaseModel):
    content_id: str  # the id stored in the class content_ids
    video_id: str
    youtube_id: str
    title: str
    deleted: bool = False  # the video itself was deleted (tombstone)
    removed: bool = False  # soft-removed from the class by the teacher (hidden from students)
    students: List[VideoStudentMetric] = []  # only students who watched the video


class ClassMember(BaseModel):
    user_id: str
    display_name: str
    email: str = ""  # only filled in for the class owner (and for the member themself)
    is_owner: bool = False
    avatar_url: Optional[str] = None  # for a future profile image
    created_at: Optional[datetime] = None  # account creation date, owner only


class JoinRequestInfo(BaseModel):
    user_id: str
    display_name: str
    email: str
    requested_at: datetime


class ClassResponse(BaseModel):
    id: str
    owner_id: str
    owner_name: str = ""
    name: str
    category: str
    role: str  # "student" | "teacher"
    join_code: str
    content_ids: List[str] = []  # for non-owners, without the soft-removed ones
    removed_content_ids: List[str] = []  # owner only: soft-removed, hidden from students
    member_ids: List[str] = []
    authorized_students: List[str] = []  # owner only
    created_at: datetime
    # The current user's relation to the class: "owner" | "member" | "invited" | "pending" | "none"
    membership: str = "none"
    member_count: int = 0
    members: List[ClassMember] = []  # filled in on the class details endpoints
    join_requests: List[JoinRequestInfo] = []  # owner only
    metrics: Optional[List[StudentMetric]] = None
    metrics_by_video: Optional[List[VideoMetrics]] = None  # owner of a teacher class only
