"""Pydantic schemas for email verification endpoints."""

from pydantic import BaseModel


class VerifyCodeRequest(BaseModel):
    code: str
