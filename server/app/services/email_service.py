"""Email delivery service.

Provider priority:
  1. Gmail SMTP (SMTP_USER + SMTP_PASSWORD set) — works with any recipient.
  2. Resend API (RESEND_API_KEY set) — works for the account owner only without a verified domain.
  3. Neither configured → raises EmailNotConfigured.

SMTP is run in a threadpool executor so it never blocks the async event loop.
"""

import asyncio
import logging
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from functools import partial

import httpx

from server.app.config import settings

logger = logging.getLogger(__name__)

SMTP_TIMEOUT_SECONDS = 20


class EmailNotConfigured(Exception):
    """Raised when no email provider is configured."""


def _send_smtp_blocking(to: str, subject: str, html: str) -> None:
    """Send an email via Gmail SMTP (STARTTLS). Runs in a thread executor."""
    smtp_user = settings.SMTP_USER
    smtp_password = settings.SMTP_PASSWORD
    from_address = settings.EMAIL_FROM or smtp_user

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = from_address
    msg["To"] = to
    msg.attach(MIMEText(html, "html", "utf-8"))

    context = ssl.create_default_context()
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=SMTP_TIMEOUT_SECONDS) as server:
        server.ehlo()
        server.starttls(context=context)
        server.ehlo()
        server.login(smtp_user, smtp_password)
        server.sendmail(from_address, [to], msg.as_string())


async def _send_via_resend(to: str, subject: str, html: str) -> None:
    """Send an email via the Resend API (async)."""
    from_address = settings.EMAIL_FROM or "onboarding@resend.dev"
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={"from": from_address, "to": [to], "subject": subject, "html": html},
        )
        response.raise_for_status()


async def send_email(to: str, subject: str, html: str) -> None:
    """Send an email using the first available provider.

    Raises:
        EmailNotConfigured: when no SMTP or Resend credentials are configured.
        Exception: when the chosen provider fails to deliver.
    """
    if settings.SMTP_USER and settings.SMTP_PASSWORD:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, partial(_send_smtp_blocking, to, subject, html))
        return

    if settings.RESEND_API_KEY:
        await _send_via_resend(to, subject, html)
        return

    raise EmailNotConfigured("No email provider configured (SMTP_USER/SMTP_PASSWORD or RESEND_API_KEY are empty).")
