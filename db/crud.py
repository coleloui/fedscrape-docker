import datetime
from typing import Optional

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col, desc, select

from db.models import AlertSubscription, Notification, RateRecord, User


async def upsert_record(session: AsyncSession, record: RateRecord) -> None:
    """Insert or update a single RateRecord, keyed on date."""
    values = record.model_dump(exclude={"id"})
    stmt = pg_insert(RateRecord).values(**values)
    update_cols = {k: stmt.excluded[k] for k in values if k != "date"}
    stmt = stmt.on_conflict_do_update(index_elements=["date"], set_=update_cols)
    await session.execute(stmt)
    await session.commit()


async def upsert_records(session: AsyncSession, records: list[RateRecord]) -> int:
    """Upsert a batch of records. Returns the count upserted."""
    for record in records:
        await upsert_record(session, record)
    return len(records)


async def get_latest(session: AsyncSession) -> Optional[RateRecord]:
    """Return the most recent record where all core Treasury rates are present."""
    result = await session.execute(
        select(RateRecord)
        .where(col(RateRecord.treasury_10y).is_not(None))
        .where(col(RateRecord.treasury_2y).is_not(None))
        .where(col(RateRecord.treasury_1y).is_not(None))
        .order_by(desc(RateRecord.date))
        .limit(1)
    )
    return result.scalar_one_or_none()


async def get_by_date(session: AsyncSession, d: datetime.date) -> Optional[RateRecord]:
    result = await session.execute(
        select(RateRecord).where(RateRecord.date == d)
    )
    return result.scalar_one_or_none()


async def get_snapshot_for_date(
    session: AsyncSession, target_date: datetime.date
) -> Optional[RateRecord]:
    """Return the closest full record on or before `target_date`.

    Only considers records with a non-null `treasury_10y`, matching
    `get_latest`'s definition of a "complete" record — this is used for
    yield-curve snapshots, which need every maturity populated.
    """
    result = await session.execute(
        select(RateRecord)
        .where(RateRecord.date <= target_date)
        .where(RateRecord.treasury_10y.isnot(None))
        .order_by(desc(RateRecord.date))
        .limit(1)
    )
    return result.scalar_one_or_none()


async def get_series(
    session: AsyncSession,
    rate_type: str,
    limit: int = 30,
    start: Optional[datetime.date] = None,
    end: Optional[datetime.date] = None,
) -> list[dict]:
    """Return (date, value) pairs for one rate type.

    When `start` is given, returns every record with `date >= start` (and
    `date <= end` if also given), ordered oldest-to-newest, ignoring
    `limit`. Otherwise returns the most recent `limit` records, newest
    first — the original trailing-window behavior.
    """
    rate_col = col(getattr(RateRecord, rate_type))
    if start is not None:
        stmt = select(RateRecord.date, rate_col).where(RateRecord.date >= start)
        if end is not None:
            stmt = stmt.where(RateRecord.date <= end)
        stmt = stmt.order_by(RateRecord.date)
        result = await session.execute(stmt)
    else:
        result = await session.execute(
            select(RateRecord.date, rate_col)
            .order_by(desc(RateRecord.date))
            .limit(limit)
        )
    return [{"date": row[0], "value": row[1]} for row in result.all()]


async def get_recent_records(
    session: AsyncSession, limit: int = 91
) -> list[RateRecord]:
    """Return the N most recent records, newest first."""
    result = await session.execute(
        select(RateRecord).order_by(desc(RateRecord.date)).limit(limit)
    )
    return list(result.scalars().all())


async def get_average(
    session: AsyncSession, rate_type: str, days: int = 30
) -> Optional[float]:
    """Return the mean of the most recent `days` non-null values for a rate type."""
    rate_col = col(getattr(RateRecord, rate_type))
    result = await session.execute(
        select(rate_col)
        .where(rate_col.is_not(None))
        .where(rate_col != "n.a.")
        .order_by(desc(RateRecord.date))
        .limit(days)
    )
    values: list[float] = []
    for (v,) in result.all():
        try:
            values.append(float(v))
        except (TypeError, ValueError):
            pass
    return sum(values) / len(values) if values else None


async def get_user_by_email(
    session: AsyncSession, email: str
) -> User | None:
    result = await session.execute(
        select(User).where(User.email == email)
    )
    return result.scalar_one_or_none()


async def get_user_by_provider(
    session: AsyncSession, provider: str, provider_id: str
) -> User | None:
    result = await session.execute(
        select(User).where(
            User.provider == provider, User.provider_id == provider_id
        )
    )
    return result.scalar_one_or_none()


async def upsert_user(
    session: AsyncSession,
    email: str,
    name: str | None,
    avatar_url: str | None,
    provider: str,
    provider_id: str,
) -> User:
    user = await get_user_by_provider(session, provider, provider_id)
    if user:
        user.email = email
        user.name = name
        user.avatar_url = avatar_url
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user
    user = User(
        email=email,
        name=name,
        avatar_url=avatar_url,
        provider=provider,
        provider_id=provider_id,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def get_subscriptions_for_user(
    session: AsyncSession, user_id: int
) -> list[AlertSubscription]:
    result = await session.execute(
        select(AlertSubscription)
        .where(AlertSubscription.user_id == user_id)
        .order_by(AlertSubscription.created_at.desc())
    )
    return list(result.scalars().all())


async def get_active_subscriptions(
    session: AsyncSession,
) -> list[AlertSubscription]:
    result = await session.execute(
        select(AlertSubscription).where(
            AlertSubscription.active.is_(True)
        )
    )
    return list(result.scalars().all())


async def create_subscription(
    session: AsyncSession,
    user_id: int,
    rate_type: str,
    condition: str,
    threshold: float,
    webhook_url: str | None = None,
) -> AlertSubscription:
    sub = AlertSubscription(
        user_id=user_id,
        rate_type=rate_type,
        condition=condition,
        threshold=threshold,
        webhook_url=webhook_url,
    )
    session.add(sub)
    await session.commit()
    await session.refresh(sub)
    return sub


async def delete_subscription(
    session: AsyncSession, subscription_id: int, user_id: int
) -> bool:
    result = await session.execute(
        select(AlertSubscription).where(
            AlertSubscription.id == subscription_id,
            AlertSubscription.user_id == user_id,
        )
    )
    sub = result.scalar_one_or_none()
    if not sub:
        return False
    await session.delete(sub)
    await session.commit()
    return True


async def toggle_subscription(
    session: AsyncSession, subscription_id: int, user_id: int
) -> AlertSubscription | None:
    result = await session.execute(
        select(AlertSubscription).where(
            AlertSubscription.id == subscription_id,
            AlertSubscription.user_id == user_id,
        )
    )
    sub = result.scalar_one_or_none()
    if not sub:
        return None
    sub.active = not sub.active
    session.add(sub)
    await session.commit()
    await session.refresh(sub)
    return sub


async def get_notifications_for_user(
    session: AsyncSession,
    user_id: int,
    unread_only: bool = False,
    limit: int = 50,
) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == user_id)
    if unread_only:
        stmt = stmt.where(Notification.read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc()).limit(limit)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def mark_notification_read(
    session: AsyncSession, notification_id: int, user_id: int
) -> bool:
    result = await session.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        return False
    notif.read = True
    session.add(notif)
    await session.commit()
    return True


async def mark_all_notifications_read(
    session: AsyncSession, user_id: int
) -> int:
    result = await session.execute(
        select(Notification).where(
            Notification.user_id == user_id,
            Notification.read.is_(False),
        )
    )
    notifications = list(result.scalars().all())
    for notif in notifications:
        notif.read = True
        session.add(notif)
    await session.commit()
    return len(notifications)


async def create_notification(
    session: AsyncSession,
    user_id: int,
    headline: str,
    detail: str,
    subscription_id: int | None = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        subscription_id=subscription_id,
        headline=headline,
        detail=detail,
    )
    session.add(notif)
    await session.commit()
    await session.refresh(notif)
    return notif
