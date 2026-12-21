"""OAuth authentication routes."""

import logging

import httpx
from authlib.integrations.starlette_client import OAuth
from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from api.config import settings
from api.services.auth import create_token, get_current_user
from db.crud import upsert_user
from db.models import User
from db.session import get_session

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)

oauth = OAuth()

oauth.register(
    name="google",
    client_id=settings.GOOGLE_CLIENT_ID,
    client_secret=settings.GOOGLE_CLIENT_SECRET,
    server_metadata_url=(
        "https://accounts.google.com/.well-known/openid-configuration"
    ),
    client_kwargs={"scope": "openid email profile"},
)

oauth.register(
    name="github",
    client_id=settings.GITHUB_CLIENT_ID,
    client_secret=settings.GITHUB_CLIENT_SECRET,
    authorize_url="https://github.com/login/oauth/authorize",
    access_token_url="https://github.com/login/oauth/access_token",
    client_kwargs={"scope": "user:email"},
)


@router.get("/google")
async def login_google(request: Request):
    redirect_uri = f"{settings.API_BASE_URL}/auth/callback/google"
    return await oauth.google.authorize_redirect(
        request, redirect_uri
    )


@router.get("/callback/google")
async def callback_google(
    request: Request, session: AsyncSession = Depends(get_session)
):
    token = await oauth.google.authorize_access_token(request)
    userinfo = token.get("userinfo", {})
    email = userinfo.get("email", "")
    name = userinfo.get("name")
    picture = userinfo.get("picture")
    sub = userinfo.get("sub", "")

    user = await upsert_user(
        session,
        email=email,
        name=name,
        avatar_url=picture,
        provider="google",
        provider_id=sub,
    )
    jwt_token = create_token(user.id, user.email)
    return RedirectResponse(
        f"{settings.FRONTEND_URL}?token={jwt_token}"
    )


@router.get("/github")
async def login_github(request: Request):
    redirect_uri = f"{settings.API_BASE_URL}/auth/callback/github"
    return await oauth.github.authorize_redirect(
        request, redirect_uri
    )


@router.get("/callback/github")
async def callback_github(
    request: Request, session: AsyncSession = Depends(get_session)
):
    token = await oauth.github.authorize_access_token(request)
    access_token = token.get("access_token", "")

    async with httpx.AsyncClient() as client:
        resp = await client.get(
            "https://api.github.com/user",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        resp.raise_for_status()
        gh_user = resp.json()

        email_resp = await client.get(
            "https://api.github.com/user/emails",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        email_resp.raise_for_status()
        emails = email_resp.json()

    primary_email = next(
        (e["email"] for e in emails if e.get("primary")),
        gh_user.get("email", ""),
    )
    user = await upsert_user(
        session,
        email=primary_email,
        name=gh_user.get("name") or gh_user.get("login"),
        avatar_url=gh_user.get("avatar_url"),
        provider="github",
        provider_id=str(gh_user.get("id", "")),
    )
    jwt_token = create_token(user.id, user.email)
    return RedirectResponse(
        f"{settings.FRONTEND_URL}?token={jwt_token}"
    )


@router.get("/me")
async def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "avatar_url": user.avatar_url,
        "provider": user.provider,
    }
