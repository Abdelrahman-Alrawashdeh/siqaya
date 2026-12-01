"""Invitation and password-reset email, and the self-service forgot-password flow."""
import re
import smtplib

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import live, mailer, main, worker
from app.db import AuditEvent, Base, LoginThrottle, Membership, Organization, PasswordReset, User

PASSWORD = "local-test-password"


@pytest.fixture
def setup(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(engine, expire_on_commit=False)
    for module in (main, worker, live):
        monkeypatch.setattr(module, "Session", session)
    monkeypatch.setattr(main, "secure_cookie", False)
    with session.begin() as db:
        db.add_all([
            Organization(id="alpha", name="Alpha Farms", demo=True),
            User(id="admin", email="admin@example.test", password_hash=main.hasher.hash(PASSWORD)),
            User(id="viewer", email="viewer@example.test", password_hash=main.hasher.hash(PASSWORD)),
            User(id="orphan", email="orphan@example.test", password_hash=main.hasher.hash(PASSWORD)),
        ])
        db.add_all([Membership(user_id="admin", org_id="alpha", role="admin"), Membership(user_id="viewer", org_id="alpha", role="viewer")])
    with TestClient(main.app) as client:
        yield client, session


class Outbox:
    def __init__(self, monkeypatch):
        self.sent = []
        monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
        monkeypatch.setenv("SMTP_FROM", "SIQAYA <no-reply@example.test>")
        monkeypatch.setenv("SIQAYA_PUBLIC_URL", "https://app.example.test/")
        monkeypatch.setattr(mailer, "send", lambda to, subject, body: self.sent.append((to, subject, body)))


def login(client, email="admin@example.test"):
    assert client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).status_code == 204


def link_in(body, path):
    found = re.search(r"https://app\.example\.test" + re.escape(path) + r"#[A-Za-z0-9_-]{43}", body)
    assert found, body
    return found.group(0)


def test_nothing_is_sent_when_mail_is_not_configured(setup, monkeypatch):
    client, _ = setup
    for name in ("SMTP_HOST", "SMTP_FROM", "SIQAYA_PUBLIC_URL", "SIQAYA_WEB_ORIGIN"):
        monkeypatch.delenv(name, raising=False)
    login(client)
    assert client.get("/api/v1/auth/features").json() == {"email": False}
    created = client.post("/api/v1/organizations/alpha/invitations", json={"email": "new@example.test"}).json()
    assert created["emailed"] is False and created["token"]          # the link is still handed to the administrator
    assert client.post("/api/v1/auth/forgot-password", json={"email": "viewer@example.test"}).status_code == 503


def test_invitations_are_emailed_with_a_working_link(setup, monkeypatch):
    client, _ = setup
    box = Outbox(monkeypatch)
    login(client)
    created = client.post("/api/v1/organizations/alpha/invitations", json={"email": "New@Example.test"}).json()
    assert created["emailed"] is True
    to, subject, body = box.sent[0]
    assert to == "new@example.test" and "Alpha Farms" in subject
    link = link_in(body, "/auth/accept-invitation")
    assert link.endswith(created["token"])
    assert "سقاية" in body                                              # bilingual
    accepted = TestClient(main.app).post("/api/v1/auth/accept-invitation", json={"token": link.split("#")[1], "password": "a-valid-password-123"})
    assert accepted.status_code == 204


def test_admin_issued_reset_links_are_also_emailed(setup, monkeypatch):
    client, _ = setup
    box = Outbox(monkeypatch)
    login(client)
    issued = client.post("/api/v1/organizations/alpha/members/viewer/password-reset").json()
    assert issued["emailed"] is True
    to, _, body = box.sent[0]
    assert to == "viewer@example.test" and link_in(body, "/auth/reset-password").endswith(issued["token"])


def test_forgot_password_gives_the_same_answer_for_every_address(setup, monkeypatch):
    client, session = setup
    box = Outbox(monkeypatch)
    anonymous = TestClient(main.app)
    assert anonymous.get("/api/v1/auth/features").json() == {"email": True}
    known = anonymous.post("/api/v1/auth/forgot-password", json={"email": "viewer@example.test"})
    unknown = anonymous.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.test"})
    no_memberships = anonymous.post("/api/v1/auth/forgot-password", json={"email": "orphan@example.test"})
    assert known.status_code == unknown.status_code == no_memberships.status_code == 204
    assert known.content == unknown.content == b""
    assert [to for to, _, _ in box.sent] == ["viewer@example.test"]         # only a real account with a membership gets mail
    token = link_in(box.sent[0][2], "/auth/reset-password").split("#")[1]
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": token, "password": "chosen-by-the-owner-1"}).status_code == 204
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": token, "password": "chosen-again-please-1"}).status_code == 404
    other = TestClient(main.app)
    assert other.post("/api/v1/auth/login", json={"email": "viewer@example.test", "password": "chosen-by-the-owner-1"}).status_code == 204
    with session() as db:
        assert "account.password_reset_requested" in [e.action for e in db.scalars(select(AuditEvent))]


def test_a_new_request_replaces_the_previous_link(setup, monkeypatch):
    client, session = setup
    box = Outbox(monkeypatch)
    anonymous = TestClient(main.app)
    for _ in range(2):
        anonymous.post("/api/v1/auth/forgot-password", json={"email": "viewer@example.test"})
    first, second = (link_in(item[2], "/auth/reset-password").split("#")[1] for item in box.sent)
    body = {"password": "chosen-by-the-owner-1"}
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": first, **body}).status_code == 404
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": second, **body}).status_code == 204


def test_forgot_password_is_rate_limited_without_revealing_anything(setup, monkeypatch):
    client, session = setup
    box = Outbox(monkeypatch)
    anonymous = TestClient(main.app)
    statuses = {anonymous.post("/api/v1/auth/forgot-password", json={"email": "viewer@example.test"}).status_code for _ in range(9)}
    assert statuses == {204}                                                # the visitor never sees the limit
    assert len(box.sent) == 5                                              # five a quarter-hour, then quiet
    other = anonymous.post("/api/v1/auth/forgot-password", json={"email": "another@example.test"})
    assert other.status_code == 204
    with session() as db:
        assert db.scalar(select(LoginThrottle).where(LoginThrottle.key != "")) is not None


def test_a_reset_link_never_works_after_it_expires(setup, monkeypatch):
    client, session = setup
    box = Outbox(monkeypatch)
    anonymous = TestClient(main.app)
    anonymous.post("/api/v1/auth/forgot-password", json={"email": "viewer@example.test"})
    token = link_in(box.sent[0][2], "/auth/reset-password").split("#")[1]
    from datetime import timedelta
    from app.db import now
    with session.begin() as db:
        db.scalar(select(PasswordReset)).expires_at = now() - timedelta(minutes=1)
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": token, "password": "chosen-by-the-owner-1"}).status_code == 404


def test_smtp_failures_never_surface_or_leak(monkeypatch, caplog):
    monkeypatch.setenv("SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("SMTP_PORT", "1")
    monkeypatch.setenv("SMTP_FROM", "no-reply@example.test")
    monkeypatch.setenv("SIQAYA_PUBLIC_URL", "https://app.example.test")
    with caplog.at_level("WARNING", logger="siqaya.mail"):
        mailer.send("someone@example.test", "subject", "https://app.example.test/auth/reset-password#SECRETTOKEN")
    assert "could not be sent" in caplog.text
    assert "SECRETTOKEN" not in caplog.text and "someone@" not in caplog.text    # only the domain is logged


def test_smtp_uses_starttls_and_login(monkeypatch):
    calls = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None): calls.append(("connect", host, port))
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def starttls(self, context=None): calls.append(("starttls",))
        def login(self, user, password): calls.append(("login", user))
        def send_message(self, message): calls.append(("send", message["To"], message["Subject"]))

    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_FROM", "no-reply@example.test")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "secret")
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    mailer.send("a@example.test", "Hello", "Body")
    assert [item[0] for item in calls] == ["connect", "starttls", "login", "send"]
