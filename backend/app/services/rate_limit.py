"""Per-process limits on failed sign-in attempts (as in blog2video).

This is a speed bump in front of Argon2, held in memory: several workers each keep
their own count and a restart clears it. The limits that must hold everywhere (the
resend wait and the code try limit) are in the database, see verification.py.
"""

import hashlib
import time
from dataclasses import dataclass
from threading import Lock

from fastapi import HTTPException, Request


@dataclass(frozen=True)
class Policy:
    max_attempts: int
    lockout_seconds: int
    window_seconds: int  # failures older than this stop counting


class Limiter:
    """Counts failures only, so someone who types their password right is never slowed."""

    def __init__(self, policy: Policy) -> None:
        self.policy = policy
        self._entries: dict[str, dict[str, float]] = {}
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.time()
        with self._lock:
            self._sweep(now)
            entry = self._entries.get(key)
            if entry and entry["locked_until"] > now:
                wait = max(1, int(entry["locked_until"] - now))
                minutes = max(1, round(wait / 60))
                raise HTTPException(429, f"Too many tries. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
                                    headers={"Retry-After": str(wait)})

    def record_failure(self, key: str) -> None:
        now = time.time()
        with self._lock:
            entry = self._entries.get(key)
            if entry is None or now - entry["last_seen"] > self.policy.window_seconds:
                entry = {"count": 0.0, "locked_until": 0.0, "last_seen": now}
            entry["count"] += 1
            entry["last_seen"] = now
            if entry["count"] >= self.policy.max_attempts:
                entry["locked_until"] = now + self.policy.lockout_seconds
                entry["count"] = 0.0
            self._entries[key] = entry

    def clear(self, key: str) -> None:
        with self._lock:
            self._entries.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._entries.clear()

    def _sweep(self, now: float) -> None:
        if len(self._entries) < 512:
            return
        for k in [k for k, e in self._entries.items() if e["locked_until"] <= now and now - e["last_seen"] > self.policy.window_seconds]:
            self._entries.pop(k, None)


def client_key(request: Request) -> str:
    """The caller's address; behind a proxy, the first X-Forwarded-For entry."""
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def email_key(email: str) -> str:
    # hashed, so the limiter's memory is not a list of who tried to sign in
    return hashlib.sha256(email.strip().lower().encode()).hexdigest()


_MIN, _HOUR = 60, 3600
# sign-in is limited per address and per account: one alone leaves the other attack open
login_ip = Limiter(Policy(10, 15 * _MIN, 15 * _MIN))
login_email = Limiter(Policy(5, 15 * _MIN, 15 * _MIN))
register = Limiter(Policy(5, _HOUR, _HOUR))
resend = Limiter(Policy(5, _HOUR, _HOUR))
verify = Limiter(Policy(20, 15 * _MIN, 15 * _MIN))
forgot_ip = Limiter(Policy(5, _HOUR, _HOUR))
forgot_email = Limiter(Policy(5, _HOUR, _HOUR))
ALL = (login_ip, login_email, register, resend, verify, forgot_ip, forgot_email)


def reset_all() -> None:
    for limiter in ALL:
        limiter.reset()
