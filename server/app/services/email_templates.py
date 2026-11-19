"""Shared HTML layout for outgoing emails (dark card, RTL, Hebrew).

Safety rules:
  - page_title, heading, subtitle and code are escaped here with html.escape.
  - body_html is inserted as-is: callers must escape every dynamic value in it
    (email, name, links...) with html.escape, or use email_strong() below.
  - The template is built by plain string concatenation (no str.format / f-strings),
    so literal braces in future CSS cannot break it. No <script> is ever emitted.
"""

from html import escape

_TEXT_COLOR = "#e2e8f0"


def email_strong(text: str) -> str:
    """Bold, light-colored inline text (e.g. an email address), escaped."""
    return '<strong style="color:' + _TEXT_COLOR + '">' + escape(text) + "</strong>"


def render_email_layout(
    *,
    page_title: str,
    heading: str,
    body_html: str,
    subtitle: str | None = None,
    code: str | None = None,
) -> str:
    """Render the standard FocusTube email card.

    Order: heading, optional subtitle, optional large code block, body.
    """
    parts = [
        "<!DOCTYPE html>\n",
        '<html dir="rtl" lang="he">\n',
        '<head><meta charset="utf-8"><title>', escape(page_title), "</title></head>\n",
        '<body style="font-family:Arial,sans-serif;background:#0f172a;color:#e2e8f0;'
        'padding:40px 20px;text-align:right;direction:rtl">\n',
        '  <div style="max-width:480px;margin:0 auto;background:#1e293b;border-radius:16px;'
        'padding:32px;border:1px solid #334155">\n',
        '    <h1 style="font-size:22px;color:#818cf8;margin:0 0 8px">', escape(heading), "</h1>\n",
    ]
    if subtitle is not None:
        parts += ['    <p style="color:#94a3b8;margin:0 0 24px;font-size:14px">', escape(subtitle), "</p>\n"]
    if code is not None:
        parts += [
            '    <div style="background:#0f172a;border-radius:12px;padding:28px;text-align:center;margin-bottom:24px">\n',
            '      <span style="font-size:48px;font-weight:bold;letter-spacing:12px;color:#a5b4fc;'
            'font-family:monospace">', escape(code), "</span>\n",
            "    </div>\n",
        ]
    parts += [
        '    <p style="color:#94a3b8;font-size:13px;margin:0">\n',
        "      ", body_html, "\n",
        "    </p>\n",
        "  </div>\n",
        "</body>\n",
        "</html>",
    ]
    return "".join(parts)
