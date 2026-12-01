"""Slow down password guessing: five failures lock an email for fifteen minutes."""
import hashlib
from datetime import datetime, timedelta, timezone

from .db import LoginThrottle, now

MAX_FAILURES = 5
LOCK_FOR = timedelta(minutes=15)
FORGET_AFTER = timedelta(minutes=15)


def throttle_key(email: str):
    return hashlib.sha256(("login:" + email.strip().lower()).encode()).hexdigest()


def _aware(value: datetime | None):
    return value.replace(tzinfo=timezone.utc) if value is not None and value.tzinfo is None else value


def locked(db, key):
    row = db.get(LoginThrottle, key)
    until = _aware(row.locked_until) if row else None
    return until is not None and until > now()


def record_failure(db, key):
    timestamp = now()
    row = db.get(LoginThrottle, key)
    if row is None:
        row = LoginThrottle(key=key, failures=0, updated_at=timestamp)
        db.add(row)
    elif _aware(row.updated_at) < timestamp - FORGET_AFTER and not locked(db, key):
        row.failures = 0   # old, isolated failures do not accumulate
    row.failures += 1
    row.updated_at = timestamp
    if row.failures >= MAX_FAILURES:
        row.locked_until = timestamp + LOCK_FOR
        row.failures = 0


def clear_failures(db, key):
    row = db.get(LoginThrottle, key)
    if row is not None:
        db.delete(row)
