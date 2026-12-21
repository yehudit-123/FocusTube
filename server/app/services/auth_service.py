"""Authentication and authorization service.
Implements bcrypt password hashing, JWT generation, token verification, and user authentication.
"""

from datetime import datetime, timedelta, timezone
from typing import Optional
from jose import JWTError, jwt
import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from server.app.config import settings
from server.app.database import get_db
from server.app.models.user import BCRYPT_MAX_BYTES, LoginResponse

ALGORITHM = "HS256"
security_bearer = HTTPBearer(auto_error=False)

# Server-side revocation: every token carries the user's token_version (claim "tv") and stops
# working once the stored version moves on. A missing field or claim counts as 0.
TOKEN_VERSION_CLAIM = "tv"
BUMP_TOKEN_VERSION = {"$inc": {"token_version": 1}}
EXPIRED_TOKEN_MESSAGE = "פג תוקף ההתחברות או שהאסימון שגוי"


def is_admin(user: dict) -> bool:
    """Listed in ADMIN_EMAILS AND verified (anyone could register with an admin address)."""
    email = (user.get("email") or "").strip().lower()
    return bool(email) and user.get("email_verified") is True and email in settings.admin_emails


def hash_password(password: str) -> str:
    """Hashes a password with bcrypt salt."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: Optional[str]) -> bool:
    """Verifies a plain password against the bcrypt hash."""
    if not isinstance(hashed_password, str) or not hashed_password:
        return False
    plain_bytes = plain_password.encode("utf-8")
    if len(plain_bytes) > BCRYPT_MAX_BYTES:
        # bcrypt 5 raises on it instead of checking it, so it counts as a wrong password.
        return False
    try:
        return bcrypt.checkpw(plain_bytes, hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a signed JWT with 24h expiration."""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(seconds=settings.JWT_EXPIRATION_SECONDS)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_JWT, algorithm=ALGORITHM)
    return encoded_jwt


def token_version(user: dict) -> int:
    """The user's current token version (0 when the field is missing)."""
    return user.get("token_version") or 0


def login_response(user: dict, version: Optional[int] = None) -> LoginResponse:
    """The login response with a fresh token for this user, at the given (else current) version.

    After a bump done together with another write, pass token_version(user) + 1: if another bump
    raced it, the token is rejected (logged out), never wrongly accepted.
    """
    tv = token_version(user) if version is None else version
    token = create_access_token({"sub": user["id"], TOKEN_VERSION_CLAIM: tv})
    return LoginResponse(access_token=token, token_type="bearer", expires_in=settings.JWT_EXPIRATION_SECONDS)


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)
) -> dict:
    """Dependency that verifies the Bearer JWT and fetches the current user."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": "לא נמצאה הזדהות חוקית. אנא התחבר מחדש."}
        )

    return await _get_user_from_credentials(credentials)


async def get_optional_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)
) -> Optional[dict]:
    """Return the authenticated user, or None when no Bearer token was supplied."""
    if not credentials or not credentials.credentials:
        return None

    return await _get_user_from_credentials(credentials)


async def _get_user_from_credentials(credentials: HTTPAuthorizationCredentials) -> dict:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, settings.SECRET_JWT, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"message": "אסימון התחברות אינו תקין"}
            )
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": EXPIRED_TOKEN_MESSAGE}
        )

    db = get_db()
    if db is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "מסד הנתונים אינו זמין זמנית"}
        )

    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": "המשתמש לא נמצא"}
        )

    # Revoked (logout, password change or reset): treated exactly like an expired token.
    if payload.get(TOKEN_VERSION_CLAIM, 0) != token_version(user):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": EXPIRED_TOKEN_MESSAGE}
        )

    return user


async def user_from_token_or_none(credentials: Optional[HTTPAuthorizationCredentials]) -> Optional[dict]:
    """The token's user, or None when there is no token or it is expired, invalid or revoked (401).
    Other errors (database unavailable) still raise."""
    if not credentials or not credentials.credentials:
        return None
    try:
        return await _get_user_from_credentials(credentials)
    except HTTPException as exc:
        if exc.status_code == status.HTTP_401_UNAUTHORIZED:
            return None
        raise
