"""Email delivery service.

Provider priority:
  1. Gmail SMTP (SMTP_USER + SMTP_PASSWORD set) — works with any recipient.
  2. Resend API (RESEND_API_KEY set) — works for the account owner only without a verified domain.
  3. Neither configured → raises EmailNotConfigured.

SMTP is run in a threadpool executor so it never blocks the async event loop.
"""

import asyncio
import base64
import logging
import smtplib
import ssl
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from functools import partial

import httpx

from server.app.config import settings

logger = logging.getLogger(__name__)

SMTP_TIMEOUT_SECONDS = 20


class EmailNotConfigured(Exception):
    """Raised when no email provider is configured."""


def _send_smtp_blocking(to: str, subject: str, html: str, attachments=None) -> None:
    """Send an email via Gmail SMTP (STARTTLS). Runs in a thread executor."""
    smtp_user = settings.SMTP_USER
    smtp_password = settings.SMTP_PASSWORD
    from_address = settings.EMAIL_FROM or smtp_user

    msg = MIMEMultipart("mixed")
    msg["Subject"] = subject
    msg["From"] = from_address
    msg["To"] = to
    body = MIMEMultipart("alternative")
    body.attach(MIMEText(html, "html", "utf-8"))
    msg.attach(body)
    for filename, content, content_type in attachments or []:
        main_type, sub_type = content_type.split("/", 1)
        if main_type == "application":
            attachment = MIMEApplication(content, _subtype=sub_type)
        else:
            attachment = MIMEText(content.decode("utf-8"), sub_type, "utf-8")
        attachment.add_header("Content-Disposition", "attachment", filename=filename)
        msg.attach(attachment)

    context = ssl.create_default_context()
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=SMTP_TIMEOUT_SECONDS) as server:
        server.ehlo()
        server.starttls(context=context)
        server.ehlo()
        server.login(smtp_user, smtp_password)
        server.sendmail(from_address, [to], msg.as_string())


async def _send_via_resend(to: str, subject: str, html: str, attachments=None) -> None:
    """Send an email via the Resend API (async)."""
    from_address = settings.EMAIL_FROM or "onboarding@resend.dev"
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={
                "from": from_address,
                "to": [to],
                "subject": subject,
                "html": html,
                "attachments": [
                    {"filename": filename, "content": base64.b64encode(content).decode("ascii")}
                    for filename, content, _ in attachments or []
                ],
            },
        )
        response.raise_for_status()


def email_provider_configured() -> bool:
    """True when send_email has a provider to use (same conditions as send_email)."""
    return bool((settings.SMTP_USER and settings.SMTP_PASSWORD) or settings.RESEND_API_KEY)


async def send_email(to: str, subject: str, html: str, attachments=None) -> None:
    """Send an email using the first available provider.

    Raises:
        EmailNotConfigured: when no SMTP or Resend credentials are configured.
        Exception: when the chosen provider fails to deliver.
    """
    if settings.SMTP_USER and settings.SMTP_PASSWORD:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, partial(_send_smtp_blocking, to, subject, html, attachments))
        return

    if settings.RESEND_API_KEY:
        await _send_via_resend(to, subject, html, attachments)
        return

    raise EmailNotConfigured("No email provider configured (SMTP_USER/SMTP_PASSWORD or RESEND_API_KEY are empty).")


_MAX_ERROR_MESSAGE_CHARS = 120


async def send_email_best_effort(to: str, subject: str, html: str) -> bool:
    """Send a notification email without ever raising (welcome, account-deleted, ...).

    Intended for FastAPI BackgroundTasks, so a failed send never slows or breaks
    the request. Flows that must report failure to the user (verification codes,
    password emails) call send_email directly instead.

    Returns True if the email was sent, False otherwise. Logs only the exception
    type and a short message, never the recipient, body, codes, tokens or keys.
    """
    try:
        await send_email(to, subject, html)
        return True
    except EmailNotConfigured:
        logger.info("Notification email skipped: no email provider is configured.")
        return False
    except Exception as exc:
        message = str(exc).splitlines()[0] if str(exc) else ""
        logger.warning(
            "Notification email failed: %s: %s",
            type(exc).__name__,
            message[:_MAX_ERROR_MESSAGE_CHARS],
        )
        return False
