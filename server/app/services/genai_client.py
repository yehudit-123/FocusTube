"""Builds the google-genai client in one place.

GEMINI_BACKEND=studio (default): Gemini Developer API (AI Studio) with GEMINI_API_KEY.
GEMINI_BACKEND=vertex: Gemini on Vertex AI, authenticated with application default
credentials (on Cloud Run: the service account). No API key is passed in this mode.
"""

import logging
import os
import threading
from typing import Optional

import google.auth
import google.auth.transport.requests
from google import genai
from google.genai import types

from server.app.config import settings

logger = logging.getLogger(__name__)

_CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform"
_diagnostics_logged = False
_diagnostics_lock = threading.Lock()


def is_vertex() -> bool:
    return settings.GEMINI_BACKEND == "vertex"


def _vertex_credentials():
    """Application default credentials (on Cloud Run: the service account via the
    metadata server). Logs one error line and re-raises if they cannot be loaded."""
    try:
        return google.auth.default(scopes=[_CLOUD_PLATFORM_SCOPE])
    except Exception as e:
        logger.error(f"Vertex AI: could not load application default credentials: "
                     f"{type(e).__name__}: {str(e)[:300]}")
        raise


def _log_vertex_diagnostics_once(credentials, project: Optional[str]) -> None:
    """One INFO line per process. Never logs tokens, keys or other secrets.
    Runs in the worker thread that builds the client (refresh is a network call)."""
    global _diagnostics_logged
    with _diagnostics_lock:
        if _diagnostics_logged:
            return
        _diagnostics_logged = True
    valid_before = getattr(credentials, "valid", None)
    try:
        credentials.refresh(google.auth.transport.requests.Request())
        refresh = "ok"
    except Exception as e:
        refresh = f"failed: {type(e).__name__}: {str(e)[:300]}"
    logger.info(
        f"Vertex AI credentials: class={type(credentials).__name__}, "
        f"service_account={getattr(credentials, 'service_account_email', None)}, "
        f"valid_before_refresh={valid_before}, refresh={refresh}, "
        f"env GOOGLE_API_KEY={bool(os.environ.get('GOOGLE_API_KEY'))}, "
        f"GEMINI_API_KEY={bool(os.environ.get('GEMINI_API_KEY'))}, "
        f"GOOGLE_APPLICATION_CREDENTIALS={bool(os.environ.get('GOOGLE_APPLICATION_CREDENTIALS'))}, "
        f"project={project}, location={settings.GOOGLE_CLOUD_LOCATION}, model={settings.GEMINI_MODEL}"
    )


def make_genai_client(http_options: Optional[types.HttpOptions] = None) -> genai.Client:
    kwargs = {}
    if http_options is not None:
        kwargs["http_options"] = http_options
    if is_vertex():
        # Pass the credentials explicitly so every request carries an OAuth token.
        credentials, adc_project = _vertex_credentials()
        project = settings.GOOGLE_CLOUD_PROJECT or adc_project
        _log_vertex_diagnostics_once(credentials, project)
        return genai.Client(
            vertexai=True,
            credentials=credentials,
            project=project,
            location=settings.GOOGLE_CLOUD_LOCATION,
            **kwargs,
        )
    return genai.Client(api_key=settings.gemini_api_key, **kwargs)


def error_text(e: Exception) -> str:
    """Error text for logs. In vertex mode it is truncated to 300 characters."""
    text = str(e)
    return text[:300] if is_vertex() else text
