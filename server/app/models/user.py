"""User models and schemas."""

import re
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional
from datetime import datetime

# Applies wherever a password is created; login does not enforce it (older passwords may be longer).
PASSWORD_MAX_LENGTH = 20
# bcrypt refuses passwords longer than 72 UTF-8 bytes (20 four-byte characters would exceed it).
BCRYPT_MAX_BYTES = 72
PASSWORD_TOO_LONG_MESSAGE = f"על הסיסמה להכיל לכל היותר {PASSWORD_MAX_LENGTH} תווים"


def _validate_password_strength(password: str) -> str:
    """Require at most PASSWORD_MAX_LENGTH characters, a letter and a non-letter character."""
    if len(password) > PASSWORD_MAX_LENGTH or len(password.encode("utf-8")) > BCRYPT_MAX_BYTES:
        raise ValueError(PASSWORD_TOO_LONG_MESSAGE)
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
    expires_in: int  # seconds, settings.JWT_EXPIRATION_SECONDS (set by auth_service.login_response)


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
