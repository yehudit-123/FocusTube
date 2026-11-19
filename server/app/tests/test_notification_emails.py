"""Tests for the welcome and account-deleted email HTML (no email is sent).

Run with:
    python.exe -m pytest server/app/tests/test_notification_emails.py -v
"""

import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from server.app.services import notification_emails  # noqa: E402
from server.app.services.notification_emails import (  # noqa: E402
    build_account_deleted_email,
    build_welcome_email,
)


class TestWelcomeEmail(unittest.TestCase):
    def test_content_and_link_from_app_base_url(self):
        with patch.object(notification_emails.settings, "APP_BASE_URL", "https://focustube.example"):
            subject, html = build_welcome_email("Dana", "dana@example.com")
        self.assertTrue(subject)
        self.assertIn("שלום Dana,", html)
        self.assertIn("dana@example.com", html)
        self.assertIn("אומתה בהצלחה", html)
        self.assertIn('href="https://focustube.example"', html)
        self.assertIn('dir="rtl"', html)
        self.assertNotIn("<script", html.lower())


class TestAccountDeletedEmail(unittest.TestCase):
    def test_content_without_link(self):
        subject, html = build_account_deleted_email("Dana", "dana@example.com")
        self.assertTrue(subject)
        self.assertIn("שלום Dana,", html)
        self.assertIn("dana@example.com", html)
        self.assertIn("נמחקו לצמיתות", html)
        self.assertNotIn("<a ", html)


class TestEscaping(unittest.TestCase):
    def test_dynamic_values_are_escaped(self):
        evil = "<script>x</script>"
        with patch.object(notification_emails.settings, "APP_BASE_URL", 'https://x.example/"><script>'):
            _, welcome = build_welcome_email(evil, evil)
        _, deleted = build_account_deleted_email(evil, evil)
        for html in (welcome, deleted):
            self.assertNotIn("<script", html.lower())
            self.assertIn("&lt;script&gt;x&lt;/script&gt;", html)
        self.assertIn('href="https://x.example/&quot;&gt;&lt;script&gt;"', welcome)
        # Missing name falls back to a plain greeting.
        self.assertIn("שלום,", build_welcome_email(None, "a@example.com")[1])


if __name__ == "__main__":
    unittest.main()
