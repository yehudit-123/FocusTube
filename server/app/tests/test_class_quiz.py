"""The class teacher's practice quiz, PDF and email for a video of a teacher class
(routers/class_quiz.py), and the session quiz (routers/quiz.py) that now shares its helpers.

Run with:
    python.exe -m pytest server/app/tests/test_class_quiz.py -v
"""

import copy
import os
import sys
import unittest
from contextlib import contextmanager
from datetime import timedelta
from unittest.mock import AsyncMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import server.app.routers.class_quiz as class_quiz  # noqa: E402
import server.app.routers.quiz as session_quiz  # noqa: E402
from server.app.services import quiz_service  # noqa: E402
from server.app.services.email_service import EmailNotConfigured  # noqa: E402
from server.app.tests.fake_mongo import FakeDB  # noqa: E402
from server.app.tests.test_video_quota import T0, _client, make_user, run  # noqa: E402

FAKE_PDF = b"%PDF-1.4 fake"
QUESTIONS = [
    {"question": "q1", "options": ["a", "b", "c", "d"], "correct_index": 2, "explanation": "e1"},
    {"question": "q2", "options": ["a", "b", "c", "d"], "correct_index": 0, "explanation": "e2"},
]


def video(vid, status="ready", questions=True):
    segs = [{"index": 0, "start_seconds": 0, "end_seconds": 60, "questions": QUESTIONS if questions else []}]
    return {"id": vid, "youtube_id": "yt" + vid, "title": "כותרת " + vid, "duration_seconds": 60.0,
            "categories": ["אחר"], "segments": segs, "status": status, "created_at": T0}


async def seed(db):
    """teacher owns a teacher class (and a student group); student is a member of the class."""
    teacher = await make_user(db, "teacher", "teacher@example.com")
    student = await make_user(db, "student", "student@example.com")
    other = await make_user(db, "other", "other@example.com")
    for v in (video("v-ready"), video("v-proc", "processing", False), video("v-queued", "queued", False),
              video("v-failed", "questions_failed", False), video("v-empty", "ready", False), video("v-out")):
        await db.videos.insert_one(v)
    await db.content.insert_one({"id": "c-ready", "user_id": "teacher", "video_id": "v-ready", "created_at": T0})
    await db.content.insert_one({"id": "c-gone", "user_id": "teacher", "video_id": "v-deleted", "created_at": T0})
    await db.content.insert_one({"id": "c-student", "user_id": "student", "video_id": "v-ready", "created_at": T0})
    in_class = ["c-ready", "lib-v-proc", "lib-v-queued", "lib-v-failed", "lib-v-empty", "c-gone", "lib-v-ready"]
    await db.classes.insert_one({"id": "k1", "owner_id": "teacher", "role": "teacher", "name": "כיתה",
                                 "content_ids": in_class, "removed_content_ids": ["lib-v-ready"],
                                 "member_ids": ["teacher", "student"]})
    await db.classes.insert_one({"id": "g1", "owner_id": "teacher", "role": "student", "name": "קבוצה",
                                 "content_ids": ["c-ready"], "removed_content_ids": [], "member_ids": ["teacher", "student"]})
    # Another teacher's class with the same video: its owner may not reach k1 through it.
    await db.classes.insert_one({"id": "k2", "owner_id": "other", "role": "teacher", "name": "אחרת",
                                 "content_ids": ["lib-v-ready"], "removed_content_ids": [], "member_ids": ["other"]})
    return teacher, student, other


def snapshot(db):
    return {name: copy.deepcopy(col.docs) for name, col in db._cols.items()}


@contextmanager
def client_for(db, user, send=None):
    send = send or AsyncMock()
    with patch.object(class_quiz, "get_db", return_value=db), \
            patch.object(class_quiz, "create_quiz_pdf", return_value=FAKE_PDF) as pdf, \
            patch.object(quiz_service, "send_email", new=send):
        yield _client(class_quiz, user), send, pdf


BASE = "/api/classes/{k}/videos/{c}/quiz"


class TestTeacherClassQuizAccess(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.teacher, self.student, self.other = run(seed(self.db))

    def _all(self, user, k="k1", c="c-ready"):
        """Status codes of the four endpoints for `user`."""
        url = BASE.format(k=k, c=c)
        with client_for(self.db, user) as (client, send, _pdf):
            codes = (
                client.get(url).status_code,
                client.post(url + "/submit", json={"answers": [2, 1]}).status_code,
                client.get(url + "/pdf").status_code,
                client.post(url + "/email").status_code,
            )
        return codes, send

    def test_owner_gets_the_questions_without_answers(self):
        with client_for(self.db, self.teacher) as (client, _send, _pdf):
            r = client.get(BASE.format(k="k1", c="c-ready"))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"video_title": "כותרת v-ready", "questions": [
            {"question": "q1", "options": ["a", "b", "c", "d"]}, {"question": "q2", "options": ["a", "b", "c", "d"]}]})
        self.assertNotIn("correct_index", r.text)

    def test_owner_submit_scores_and_saves_nothing_and_can_repeat(self):
        before = snapshot(self.db)
        with client_for(self.db, self.teacher) as (client, _send, _pdf):
            first = client.post(BASE.format(k="k1", c="c-ready") + "/submit", json={"answers": [2, 1]})
            again = client.post(BASE.format(k="k1", c="c-ready") + "/submit", json={"answers": [2, 0]})
            short = client.post(BASE.format(k="k1", c="c-ready") + "/submit", json={"answers": [2]})
            bad = client.post(BASE.format(k="k1", c="c-ready") + "/submit", json={"answers": [2, 4]})
        self.assertEqual(first.status_code, 200)
        self.assertEqual((first.json()["score"], first.json()["total"]), (1, 2))
        self.assertEqual([x["correct_index"] for x in first.json()["results"]], [2, 0])
        self.assertEqual((again.status_code, again.json()["score"]), (200, 2))  # practice: again and again
        self.assertEqual((short.status_code, bad.status_code), (422, 422))
        self.assertEqual(snapshot(self.db), before)  # no session, no class data, nothing at all

    def test_owner_downloads_the_pdf(self):
        with client_for(self.db, self.teacher) as (client, _send, pdf):
            r = client.get(BASE.format(k="k1", c="lib-v-ready") + "/pdf")  # a soft-removed one: still the teacher's
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.content, r.headers["content-type"]), (FAKE_PDF, "application/pdf"))
        self.assertIn('filename="focustube-quiz.pdf"', r.headers["content-disposition"])
        video_arg, questions_arg = pdf.call_args.args
        self.assertEqual((video_arg["id"], len(questions_arg)), ("v-ready", 2))

    def test_owner_emails_the_pdf_to_own_address_through_the_shared_helper(self):
        with client_for(self.db, self.teacher) as (client, send, _pdf):
            r = client.post(BASE.format(k="k1", c="c-ready") + "/email")
        self.assertEqual((r.status_code, r.json()), (200, {"message": "המבחן נשלח לכתובת הדוא״ל שלך"}))
        send.assert_awaited_once()
        to, subject, html = send.call_args.args
        self.assertEqual((to, subject), ("teacher@example.com", "המבחן שלך מ-FocusTube"))
        self.assertIn("כותרת v-ready", html)
        self.assertEqual(send.call_args.kwargs["attachments"], [("focustube-quiz.pdf", FAKE_PDF, "application/pdf")])

    def test_student_member_is_rejected_everywhere(self):
        codes, send = self._all(self.student)
        self.assertEqual(codes, (404, 404, 404, 404))
        send.assert_not_awaited()
        # Not with the student's own content id either.
        self.assertEqual(self._all(self.student, c="c-student")[0], (404, 404, 404, 404))

    def test_another_teacher_is_rejected_even_with_the_same_video_in_their_class(self):
        codes, send = self._all(self.other)
        self.assertEqual(codes, (404, 404, 404, 404))
        send.assert_not_awaited()

    def test_non_member_is_rejected(self):
        stranger = run(make_user(self.db, "stranger", "s@example.com"))
        self.assertEqual(self._all(stranger)[0], (404, 404, 404, 404))

    def test_guest_is_rejected(self):
        app = FastAPI()
        app.include_router(class_quiz.router)  # the real auth dependency, no token
        client = TestClient(app)
        url = BASE.format(k="k1", c="c-ready")
        with patch.object(class_quiz, "get_db", return_value=self.db):
            codes = (client.get(url).status_code, client.post(url + "/submit", json={"answers": [0, 0]}).status_code,
                     client.get(url + "/pdf").status_code, client.post(url + "/email").status_code)
        self.assertEqual(codes, (401, 401, 401, 401))

    def test_student_group_of_the_same_owner_is_rejected(self):
        self.assertEqual(self._all(self.teacher, k="g1")[0], (404, 404, 404, 404))

    def test_video_not_in_the_class_is_rejected(self):
        self.assertEqual(self._all(self.teacher, c="lib-v-out")[0], (404, 404, 404, 404))
        self.assertEqual(self._all(self.teacher, c="c-student")[0], (404, 404, 404, 404))
        self.assertEqual(self._all(self.teacher, k="nope")[0], (404, 404, 404, 404))

    def test_videos_without_questions_are_rejected(self):
        for c in ("lib-v-proc", "lib-v-queued", "lib-v-failed", "lib-v-empty"):
            codes, send = self._all(self.teacher, c=c)
            self.assertEqual(codes, (404, 404, 404, 404), c)
            send.assert_not_awaited()
        with client_for(self.db, self.teacher) as (client, _s, _p):
            self.assertEqual(client.get(BASE.format(k="k1", c="lib-v-failed")).json(),
                             {"detail": {"message": "לא נמצאו שאלות עבור הסרטון"}})

    def test_deleted_video_is_rejected(self):
        self.assertEqual(self._all(self.teacher, c="c-gone")[0], (404, 404, 404, 404))
        with client_for(self.db, self.teacher) as (client, _s, _p):
            self.assertEqual(client.get(BASE.format(k="k1", c="c-gone")).json(), {"detail": {"message": "הסרטון הוסר"}})


class TestTeacherClassQuizEmail(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.teacher, _student, _other = run(seed(self.db))
        self.url = BASE.format(k="k1", c="c-ready") + "/email"

    def test_unverified_email_is_refused_and_nothing_sent(self):
        unverified = dict(self.teacher, email_verified=False)
        with client_for(self.db, unverified) as (client, send, _pdf):
            r = client.post(self.url)
        self.assertEqual(r.status_code, 403)
        send.assert_not_awaited()

    def test_one_email_per_minute(self):
        clock = [T0]
        real_datetime = class_quiz.datetime

        class FakeDatetime(real_datetime):
            @classmethod
            def now(cls, tz=None):
                return clock[0]

        with patch.object(class_quiz, "datetime", FakeDatetime), \
                client_for(self.db, self.teacher) as (client, send, _pdf):
            first = client.post(self.url)
            clock[0] = T0 + timedelta(seconds=20)
            second = client.post(self.url)
            clock[0] = T0 + timedelta(seconds=61)
            third = client.post(self.url)
        self.assertEqual(first.status_code, 200)
        self.assertEqual((second.status_code, second.json()), (429, {"detail": {"message": "יש להמתין עוד 40 שניות לפני שליחה חוזרת"}}))
        self.assertEqual(third.status_code, 200)
        self.assertEqual(send.await_count, 2)

    def test_a_failed_send_does_not_count(self):
        with client_for(self.db, self.teacher, send=AsyncMock(side_effect=EmailNotConfigured("x"))) as (client, _s, _p):
            r = client.post(self.url)
        self.assertEqual((r.status_code, r.json()), (503, {"detail": {"message": "שירות הדוא״ל אינו זמין כרגע"}}))
        self.assertIsNone(run(self.db.quiz_email_limits.find_one({"_id": "teacher"})))
        with client_for(self.db, self.teacher, send=AsyncMock(side_effect=RuntimeError("smtp down"))) as (client, _s, _p):
            r = client.post(self.url)
        self.assertEqual((r.status_code, r.json()), (503, {"detail": {"message": "שליחת המבחן נכשלה, ניתן לנסות שוב"}}))
        with client_for(self.db, self.teacher) as (client, send, _p):
            self.assertEqual(client.post(self.url).status_code, 200)  # right away
            send.assert_awaited_once()


class TestSessionQuizUnchanged(unittest.TestCase):
    """The session quiz keeps its behaviour after moving its scoring and email to quiz_service."""

    def setUp(self):
        self.db = FakeDB()
        self.user = run(make_user(self.db, "u1", "u1@example.com"))
        run(self.db.videos.insert_one(video("v1")))
        run(self.db.sessions.insert_one({"id": "s1", "user_id": "u1", "content_id": "lib-v1"}))

    @contextmanager
    def _client(self, user, send=None):
        send = send or AsyncMock()
        with patch.object(session_quiz, "get_db", return_value=self.db), \
                patch.object(session_quiz, "create_quiz_pdf", return_value=FAKE_PDF), \
                patch.object(quiz_service, "send_email", new=send):
            yield _client(session_quiz, user), send

    def test_submit_scores_once_and_marks_the_session(self):
        with self._client(self.user) as (client, _send):
            short = client.post("/api/videos/v1/quiz/submit?session_id=s1", json={"answers": [2]})
            first = client.post("/api/videos/v1/quiz/submit?session_id=s1", json={"answers": [2, 1]})
            again = client.post("/api/videos/v1/quiz/submit?session_id=s1", json={"answers": [2, 1]})
        self.assertEqual(short.status_code, 422)
        self.assertEqual(first.json(), {"score": 1, "total": 2, "results": [
            {"question": "q1", "options": ["a", "b", "c", "d"], "selected_index": 2, "correct_index": 2, "is_correct": True},
            {"question": "q2", "options": ["a", "b", "c", "d"], "selected_index": 1, "correct_index": 0, "is_correct": False}]})
        self.assertEqual(again.status_code, 409)
        self.assertTrue(run(self.db.sessions.find_one({"id": "s1"}))["quiz_submitted"])

    def test_email_rules_and_messages(self):
        with self._client(dict(self.user, email_verified=False)) as (client, send):
            self.assertEqual(client.post("/api/videos/v1/quiz/email?session_id=s1").status_code, 403)
            send.assert_not_awaited()
        with self._client(self.user) as (client, send):
            r = client.post("/api/videos/v1/quiz/email?session_id=s1")
            again = client.post("/api/videos/v1/quiz/email?session_id=s1")
        self.assertEqual((r.status_code, r.json()), (200, {"message": "המבחן נשלח לכתובת הדוא״ל שלך"}))
        self.assertEqual(again.status_code, 200)  # no rate limit here, as before
        self.assertEqual(send.call_args.args[0], "u1@example.com")
        with self._client(self.user, send=AsyncMock(side_effect=EmailNotConfigured("x"))) as (client, _send):
            self.assertEqual(client.post("/api/videos/v1/quiz/email?session_id=s1").status_code, 503)


if __name__ == "__main__":
    unittest.main()
