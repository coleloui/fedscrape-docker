"""JWT token and OAuth helper utilities."""

import datetime
from typing import Optional

from fastapi import Depends, HTTPException, Request
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from api.config import settings
from db.crud import get_user_by_email
from db.models import User
from db.session import get_session

ALGORITHM = "HS256"
TOKEN_EXPIRE_DAYS = 30


def create_token(user_id: int, email: str) -> str:
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": datetime.datetime.now(datetime.UTC)
        + datetime.timedelta(days=TOKEN_EXPIRE_DAYS),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(
        token, settings.JWT_SECRET, algorithms=[ALGORITHM]
    )


async def get_current_user(
    request: Request, session: AsyncSession = Depends(get_session)
) -> User:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = auth_header[7:]
    try:
        payload = decode_token(token)
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
    email = payload.get("email")
    if not email:
        raise HTTPException(
            status_code=401, detail="Invalid token payload"
        )
    user = await get_user_by_email(session, email)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def get_optional_user(
    request: Request, session: AsyncSession = Depends(get_session)
) -> Optional[User]:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header[7:]
    try:
        payload = decode_token(token)
    except JWTError:
        return None
    email = payload.get("email")
    if not email:
        return None
    return await get_user_by_email(session, email)
