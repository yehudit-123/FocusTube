"""Notification emails (welcome, account deleted), built on the shared layout.

Each builder returns (subject, html). Every dynamic value is escaped with
html.escape (directly or via email_strong). Send them with send_email_best_effort.
"""

from html import escape

from server.app.config import settings
from server.app.services.email_templates import email_strong, render_email_layout

_LINK_STYLE = "color:#818cf8"


def _greeting(display_name: str | None) -> str:
    name = (display_name or "").strip()
    return ("שלום " + escape(name) + ",") if name else "שלום,"


def build_welcome_email(display_name: str | None, email: str) -> tuple[str, str]:
    """Sent once, when an account's email becomes verified."""
    url = settings.APP_BASE_URL
    body_html = (
        _greeting(display_name) + "<br>\n"
        "      כתובת האימייל " + email_strong(email) + " אומתה בהצלחה ומקושרת לחשבון FocusTube שלך.<br>\n"
        '      לכניסה לאתר: <a href="' + escape(url, quote=True) + '" style="' + _LINK_STYLE + '">'
        + escape(url) + "</a>"
    )
    html = render_email_layout(
        page_title="FocusTube — האימייל אומת",
        heading="FocusTube — כתובת האימייל אומתה",
        body_html=body_html,
    )
    return "כתובת האימייל שלך אומתה ב-FocusTube", html


def build_account_deleted_email(display_name: str | None, email: str) -> tuple[str, str]:
    """Sent after the account and all its data were permanently deleted."""
    body_html = (
        _greeting(display_name) + "<br>\n"
        "      חשבון FocusTube המקושר לכתובת " + email_strong(email)
        + " וכל הנתונים המשויכים אליו נמחקו לצמיתות."
    )
    html = render_email_layout(
        page_title="FocusTube — החשבון נמחק",
        heading="FocusTube — החשבון נמחק",
        body_html=body_html,
    )
    return "חשבון FocusTube שלך נמחק", html
