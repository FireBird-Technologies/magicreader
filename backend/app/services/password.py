"""Password hashing and policy for email sign-in (Argon2id, as in blog2video).

Argon2id has no input length limit (bcrypt silently cuts at 72 bytes) and keeps its
parameters inside each hash, so the cost can be raised later and old hashes upgraded
on the next sign-in through needs_rehash.
"""

import re

from argon2 import PasswordHasher
from argon2.exceptions import HashingError, InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException

MIN_LENGTH = 8
MAX_LENGTH = 256  # a bound on hashing work, not a security limit; longer is refused, never cut
_UPPER = re.compile(r"[A-Z]")
_SPECIAL = re.compile(r"[^A-Za-z0-9]")

_hasher = PasswordHasher()
# checked against when an email has no account, so "no such account" takes as long
# as "wrong password" and the sign-in form can't be used to find out who has one
_DUMMY = _hasher.hash("magicreader-no-such-account")


def validate_password(password: str) -> None:
    """The rules for a password being set. Never applied at sign-in, so a new rule
    can't lock anyone out of an account they already have."""
    if len(password) < MIN_LENGTH:
        raise HTTPException(422, f"Use at least {MIN_LENGTH} characters")
    if len(password) > MAX_LENGTH:
        raise HTTPException(422, f"Use at most {MAX_LENGTH} characters")
    if not _UPPER.search(password):
        raise HTTPException(422, "Add a capital letter")
    if not _SPECIAL.search(password):
        raise HTTPException(422, "Add a symbol or space, such as ! or #")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """False for no hash (a Google account) or a wrong password; never raises."""
    if not password_hash:
        verify_dummy()
        return False
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def verify_dummy() -> None:
    try:
        _hasher.verify(_DUMMY, "")
    except (VerifyMismatchError, InvalidHashError, VerificationError, HashingError):
        pass


def needs_rehash(password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False
