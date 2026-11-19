"""Tests for the shared email helpers (best-effort sender, HTML layout, APP_BASE_URL).

No real email is sent: the provider is always mocked.

Run with:
    python.exe -m pytest server/app/tests/test_email_helpers.py -v
"""

import asyncio
import os
import sys
import unittest
from unittest.mock import AsyncMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from server.app.services import email_service  # noqa: E402
from server.app.services.email_service import EmailNotConfigured, send_email_best_effort  # noqa: E402


def _run(coro):
    return asyncio.run(coro)


class TestSendEmailBestEffort(unittest.TestCase):
    def test_returns_false_when_no_provider_configured(self):
        # Real send_email with every provider setting empty → EmailNotConfigured inside.
        with (
            patch.object(email_service.settings, "SMTP_USER", ""),
            patch.object(email_service.settings, "SMTP_PASSWORD", ""),
            patch.object(email_service.settings, "RESEND_API_KEY", ""),
            self.assertLogs(email_service.logger, level="INFO") as logs,
        ):
            self.assertFalse(_run(send_email_best_effort("a@example.com", "s", "<p>secret-body</p>")))
        self.assertTrue(all(r.levelname == "INFO" for r in logs.records))
        self.assertNotIn("secret-body", "\n".join(logs.output))

    def test_returns_false_when_provider_raises(self):
        failing = AsyncMock(side_effect=RuntimeError("smtp down\nsecond line with details"))
        with (
            patch.object(email_service, "send_email", new=failing),
            self.assertLogs(email_service.logger, level="WARNING") as logs,
        ):
            self.assertFalse(_run(send_email_best_effort("a@example.com", "s", "<p>code 123456</p>")))
        output = "\n".join(logs.output)
        self.assertIn("RuntimeError", output)
        self.assertIn("smtp down", output)
        self.assertNotIn("second line", output)
        self.assertNotIn("123456", output)
        self.assertNotIn("a@example.com", output)

    def test_returns_true_on_success(self):
        ok = AsyncMock(return_value=None)
        with patch.object(email_service, "send_email", new=ok):
            self.assertTrue(_run(send_email_best_effort("a@example.com", "s", "<p>hi</p>")))
        ok.assert_awaited_once_with("a@example.com", "s", "<p>hi</p>")

    def test_resend_provider_failure_is_swallowed(self):
        # Provider-level mock: Resend "configured" but its HTTP call fails.
        with (
            patch.object(email_service.settings, "SMTP_USER", ""),
            patch.object(email_service.settings, "SMTP_PASSWORD", ""),
            patch.object(email_service.settings, "RESEND_API_KEY", "dummy-key"),
            patch.object(email_service, "_send_via_resend", new=AsyncMock(side_effect=ConnectionError("boom"))),
            self.assertLogs(email_service.logger, level="WARNING") as logs,
        ):
            self.assertFalse(_run(send_email_best_effort("a@example.com", "s", "<p>x</p>")))
        self.assertNotIn("dummy-key", "\n".join(logs.output))


class TestVerificationEmailHtml(unittest.TestCase):
    def test_contains_code_and_email(self):
        from server.app.routers.verify import _build_email_html

        html = _build_email_html("042917", "user@example.com")
        self.assertIn("042917", html)
        self.assertIn("user@example.com", html)
        self.assertIn('dir="rtl"', html)
        self.assertNotIn("<script", html.lower())

    def test_dynamic_values_are_escaped(self):
        from server.app.routers.verify import _build_email_html

        html = _build_email_html("<b>1</b>", "<script>x</script>")
        self.assertIn("&lt;script&gt;x&lt;/script&gt;", html)
        self.assertIn("&lt;b&gt;1&lt;/b&gt;", html)
        self.assertNotIn("<script", html.lower())


class TestAppBaseUrl(unittest.TestCase):
    def test_default_and_trailing_slash(self):
        from server.app.config import Settings

        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("APP_BASE_URL", None)
            self.assertEqual(Settings(_env_file=None).APP_BASE_URL, "http://localhost:3000")
        with patch.dict(os.environ, {"APP_BASE_URL": "https://focustube.example/ "}):
            self.assertEqual(Settings(_env_file=None).APP_BASE_URL, "https://focustube.example")


if __name__ == "__main__":
    unittest.main()
