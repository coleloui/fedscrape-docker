"""Evaluate alert subscriptions and fire notifications/webhooks."""

import logging

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from db.crud import (
    create_notification,
    get_active_subscriptions,
    get_latest,
)
from db.models import AlertSubscription, RateRecord

logger = logging.getLogger(__name__)


def _get_rate_value(
    record: RateRecord, rate_type: str
) -> float | None:
    if rate_type.startswith("spread:"):
        parts = rate_type.split(":")
        if len(parts) != 3:
            return None
        val_a = getattr(record, parts[1], None)
        val_b = getattr(record, parts[2], None)
        try:
            return float(val_a) - float(val_b)
        except (TypeError, ValueError):
            return None
    val = getattr(record, rate_type, None)
    if val is None:
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _check_condition(
    sub: AlertSubscription, current_value: float
) -> bool:
    if sub.condition == "above":
        return current_value > sub.threshold
    if sub.condition == "below":
        return current_value < sub.threshold
    if sub.condition == "crosses":
        return abs(current_value - sub.threshold) < 0.005
    return False


def _format_rate_label(rate_type: str) -> str:
    if rate_type.startswith("spread:"):
        parts = rate_type.split(":")
        a = (
            parts[1].replace("_", " ").title()
            if len(parts) > 1
            else "?"
        )
        b = (
            parts[2].replace("_", " ").title()
            if len(parts) > 2
            else "?"
        )
        return f"{a} / {b} Spread"
    return rate_type.replace("_", " ").title()


async def evaluate_alerts(session: AsyncSession) -> int:
    record = await get_latest(session)
    if record is None:
        return 0

    subs = await get_active_subscriptions(session)
    fired = 0

    for sub in subs:
        value = _get_rate_value(record, sub.rate_type)
        if value is None:
            continue
        if not _check_condition(sub, value):
            continue

        label = _format_rate_label(sub.rate_type)
        headline = (
            f"{label} is {sub.condition} {sub.threshold:.2f}%"
        )
        detail = (
            f"Current value: {value:.2f}% "
            f"(threshold: {sub.threshold:.2f}%, "
            f"as of {record.date})"
        )

        await create_notification(
            session,
            user_id=sub.user_id,
            headline=headline,
            detail=detail,
            subscription_id=sub.id,
        )
        fired += 1

        if sub.webhook_url:
            await _fire_webhook(
                sub.webhook_url, headline, detail, value
            )

    return fired


async def _fire_webhook(
    url: str, headline: str, detail: str, value: float
) -> None:
    payload = {
        "event": "rate_alert",
        "headline": headline,
        "detail": detail,
        "value": value,
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, json=payload)
            logger.info(
                "Webhook %s responded %s", url, resp.status_code
            )
    except Exception:
        logger.exception("Webhook delivery failed for %s", url)
