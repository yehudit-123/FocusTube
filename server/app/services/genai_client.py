"""Builds the google-genai client in one place.

GEMINI_BACKEND=studio (default): Gemini Developer API (AI Studio) with GEMINI_API_KEY.
GEMINI_BACKEND=vertex: Gemini on Vertex AI, authenticated with application default
credentials (on Cloud Run: the service account). No API key is passed in this mode.
"""

from typing import Optional

from google import genai
from google.genai import types

from server.app.config import settings


def is_vertex() -> bool:
    return settings.GEMINI_BACKEND == "vertex"


def make_genai_client(http_options: Optional[types.HttpOptions] = None) -> genai.Client:
    kwargs = {}
    if http_options is not None:
        kwargs["http_options"] = http_options
    if is_vertex():
        return genai.Client(
            vertexai=True,
            # Empty project -> the SDK takes it from the application default credentials.
            project=settings.GOOGLE_CLOUD_PROJECT or None,
            location=settings.GOOGLE_CLOUD_LOCATION,
            **kwargs,
        )
    return genai.Client(api_key=settings.gemini_api_key, **kwargs)


def error_text(e: Exception) -> str:
    """Error text for logs. In vertex mode it is truncated to 300 characters."""
    text = str(e)
    return text[:300] if is_vertex() else text
