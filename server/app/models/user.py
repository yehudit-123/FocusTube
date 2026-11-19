"""User models and schemas."""

import re
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional
from datetime import datetime


def _validate_password_strength(password: str) -> str:
    """Require at least one letter and at least one non-letter character."""
    if not re.search(r'[A-Za-zא-ת]', password):
        raise ValueError("הסיסמה חייבת להכיל לפחות אות אחת")
    if not re.search(r'[^A-Za-zא-ת]', password):
        raise ValueError("הסיסמה חייבת להכיל לפחות תו אחד שאינו אות (ספרה או סימן)")
    return password


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    display_name: str = Field(..., min_length=2)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        return _validate_password_strength(v)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class GoogleLoginRequest(BaseModel):
    credential: str = Field(..., min_length=1)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 86400  # 24 hours in seconds


class UserResponse(BaseModel):
    id: str
    email: str
    display_name: str
    avatar_url: Optional[str] = None
    created_at: datetime
    email_verified: bool = False
    has_password: bool = True


class UpdateUserRequest(BaseModel):
    display_name: Optional[str] = Field(None, min_length=2)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetValidateRequest(BaseModel):
    token: str = Field(..., min_length=1, max_length=256)


class PasswordResetConfirmRequest(BaseModel):
    token: str = Field(..., min_length=1, max_length=256)
    new_password: str = Field(..., min_length=8)

    @field_validator("new_password")
    @classmethod
    def new_password_strength(cls, v: str) -> str:
        return _validate_password_strength(v)


class ChangePasswordRequest(BaseModel):
    current_password: Optional[str] = None
    new_password: str = Field(..., min_length=8)

    @field_validator("new_password")
    @classmethod
    def new_password_strength(cls, v: str) -> str:
        return _validate_password_strength(v)
