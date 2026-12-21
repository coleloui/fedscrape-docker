"""Rate alert subscription and notification routes."""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from api.services.auth import get_current_user
from db.crud import (
    create_subscription,
    delete_subscription,
    get_notifications_for_user,
    get_subscriptions_for_user,
    mark_all_notifications_read,
    mark_notification_read,
    toggle_subscription,
)
from db.models import User
from db.session import get_session

router = APIRouter(prefix="/alerts", tags=["alerts"])
logger = logging.getLogger(__name__)


class SubscriptionCreate(BaseModel):
    rate_type: str
    condition: str
    threshold: float
    webhook_url: Optional[str] = None


class SubscriptionResponse(BaseModel):
    id: int
    rate_type: str
    condition: str
    threshold: float
    webhook_url: Optional[str]
    active: bool

    model_config = {"from_attributes": True}


class NotificationResponse(BaseModel):
    id: int
    subscription_id: Optional[int]
    headline: str
    detail: str
    read: bool
    created_at: str

    model_config = {"from_attributes": True}


@router.get(
    "/subscriptions", response_model=list[SubscriptionResponse]
)
async def list_subscriptions(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    subs = await get_subscriptions_for_user(session, user.id)
    return subs


@router.post(
    "/subscriptions", response_model=SubscriptionResponse
)
async def add_subscription(
    body: SubscriptionCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    if body.condition not in ("above", "below", "crosses"):
        raise HTTPException(
            status_code=422,
            detail="condition must be above, below, or crosses",
        )
    sub = await create_subscription(
        session,
        user_id=user.id,
        rate_type=body.rate_type,
        condition=body.condition,
        threshold=body.threshold,
        webhook_url=body.webhook_url,
    )
    return sub


@router.delete("/subscriptions/{subscription_id}")
async def remove_subscription(
    subscription_id: int,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    deleted = await delete_subscription(
        session, subscription_id, user.id
    )
    if not deleted:
        raise HTTPException(
            status_code=404, detail="Subscription not found"
        )
    return {"ok": True}


@router.post("/subscriptions/{subscription_id}/toggle")
async def toggle_sub(
    subscription_id: int,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    sub = await toggle_subscription(
        session, subscription_id, user.id
    )
    if not sub:
        raise HTTPException(
            status_code=404, detail="Subscription not found"
        )
    return SubscriptionResponse.model_validate(sub)


@router.get(
    "/notifications", response_model=list[NotificationResponse]
)
async def list_notifications(
    unread_only: bool = Query(False),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    notifs = await get_notifications_for_user(
        session, user.id, unread_only=unread_only
    )
    return notifs


@router.post("/notifications/{notification_id}/read")
async def read_notification(
    notification_id: int,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    ok = await mark_notification_read(
        session, notification_id, user.id
    )
    if not ok:
        raise HTTPException(
            status_code=404, detail="Notification not found"
        )
    return {"ok": True}


@router.post("/notifications/read-all")
async def read_all_notifications(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    count = await mark_all_notifications_read(session, user.id)
    return {"marked": count}
