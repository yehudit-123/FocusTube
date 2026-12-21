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
from server.app.models.user import BCRYPT_MAX_BYTES

ALGORITHM = "HS256"
security_bearer = HTTPBearer(auto_error=False)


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
            detail={"message": "פג תוקף ההתחברות או שהאסימון שגוי"}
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

    return user
