"""Regression: a password that breaks a rule must give 422 (not 500) and never be echoed or logged.

Run with:
    python.exe -m pytest server/app/tests/test_validation_errors.py -v
"""

import logging
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

SECRET = "SecretLettersOnly"  # 8+ characters, no non-letter -> breaks a password rule


class TestPasswordRuleValidationErrors(unittest.TestCase):
    def _check(self, client, url, body, headers=None):
        with self.assertLogs(level="DEBUG") as logs:
            logging.getLogger().debug("capture start")  # assertLogs needs at least one record
            r = client.post(url, json=body, headers=headers or {})
        self.assertEqual(r.status_code, 422, r.text)
        data = r.json()
        self.assertEqual(set(data), {"message", "details"})
        self.assertTrue(data["details"])
        self.assertNotIn(SECRET, r.text)
        self.assertNotIn(SECRET, "\n".join(logs.output))

    def test_register_and_change_password(self):
        from fastapi.testclient import TestClient
        from server.app.main import app
        from server.app.services.auth_service import get_current_user

        async def _unverified_user():
            return {"id": "u1", "email": "a@example.com", "password_hash": None, "email_verified": False}

        app.dependency_overrides[get_current_user] = _unverified_user
        try:
            # No lifespan (no "with"), so no database connection is attempted.
            client = TestClient(app, raise_server_exceptions=False)
            self._check(client, "/api/auth/register",
                        {"email": "a@example.com", "password": SECRET, "display_name": "Ab"})
            self._check(client, "/api/users/me/change-password", {"new_password": SECRET})
        finally:
            app.dependency_overrides.pop(get_current_user, None)


if __name__ == "__main__":
    unittest.main()
