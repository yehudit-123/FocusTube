"""Pydantic schemas for email verification endpoints."""

from pydantic import BaseModel, EmailStr


class VerifyCodeRequest(BaseModel):
    code: str


class PreSendRequest(BaseModel):
    email: EmailStr


class PreConfirmRequest(BaseModel):
    email: EmailStr
    code: str
