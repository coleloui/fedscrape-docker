"""Compute notable rate movements from recent H.15 data."""

import datetime
import logging
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from api.models.rate import NotableEvent, slug_to_display
from db.crud import get_recent_records
from db.models import RateRecord

logger = logging.getLogger(__name__)

KEY_RATES = [
    "federal_funds",
    "treasury_2y",
    "treasury_10y",
    "treasury_30y",
    "bank_prime_loan",
]

LOOKBACK_DAYS = 91


def _parse_float(value: Optional[str]) -> Optional[float]:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _daily_changes(records: list[RateRecord], slug: str) -> list[float]:
    """Absolute daily changes for consecutive records (newest-first)."""
    changes: list[float] = []
    for i in range(len(records) - 1):
        cur = _parse_float(getattr(records[i], slug))
        prev = _parse_float(getattr(records[i + 1], slug))
        if cur is not None and prev is not None:
            changes.append(abs(cur - prev))
    return changes


def _all_values(records: list[RateRecord], slug: str) -> list[float]:
    return [v for r in records if (v := _parse_float(getattr(r, slug))) is not None]


def _detect_large_moves(
    records: list[RateRecord],
) -> list[NotableEvent]:
    """Flag daily moves in the top 10% of the last 90 trading days."""
    if len(records) < 2:
        return []

    latest, previous = records[0], records[1]
    events: list[NotableEvent] = []

    for slug in KEY_RATES:
        cur = _parse_float(getattr(latest, slug))
        prev = _parse_float(getattr(previous, slug))
        if cur is None or prev is None:
            continue

        change = cur - prev
        change_bps = change * 100

        if abs(change_bps) < 3:
            continue

        changes = _daily_changes(records, slug)
        if len(changes) < 5:
            continue

        threshold = sorted(changes)[int(len(changes) * 0.9)]
        if abs(change) <= threshold:
            continue

        name = slug_to_display(slug)
        sign = "+" if change_bps >= 0 else ""
        events.append(
            NotableEvent(
                type="large_move",
                severity="high" if abs(change_bps) >= 10 else "medium",
                rate_type=slug,
                headline=f"{name}: {sign}{change_bps:.0f}bps today",
                detail=f"Largest daily move in {len(changes)} trading days",
            )
        )

    return events


def _detect_period_extremes(records: list[RateRecord]) -> list[NotableEvent]:
    if len(records) < 10:
        return []

    latest = records[0]
    events: list[NotableEvent] = []

    for slug in KEY_RATES:
        cur = _parse_float(getattr(latest, slug))
        if cur is None:
            continue

        values = _all_values(records, slug)
        if len(values) < 10:
            continue

        name = slug_to_display(slug)
        if cur >= max(values):
            events.append(
                NotableEvent(
                    type="period_extreme",
                    severity="medium",
                    rate_type=slug,
                    headline=f"{name}: 90-day high",
                    detail=f"At {cur:.2f}%, highest in {len(values)} trading days",
                )
            )
        elif cur <= min(values):
            events.append(
                NotableEvent(
                    type="period_extreme",
                    severity="medium",
                    rate_type=slug,
                    headline=f"{name}: 90-day low",
                    detail=f"At {cur:.2f}%, lowest in {len(values)} trading days",
                )
            )

    return events


def _detect_round_crosses(records: list[RateRecord]) -> list[NotableEvent]:
    if len(records) < 2:
        return []

    latest, previous = records[0], records[1]
    events: list[NotableEvent] = []

    for slug in KEY_RATES:
        cur = _parse_float(getattr(latest, slug))
        prev = _parse_float(getattr(previous, slug))
        if cur is None or prev is None:
            continue

        # Check 0.50% boundaries from 0 to 15%
        for half in range(0, 31):
            boundary = half * 0.5
            crossed_up = prev < boundary <= cur
            crossed_down = prev > boundary >= cur
            if crossed_up or crossed_down:
                name = slug_to_display(slug)
                direction = "above" if crossed_up else "below"
                events.append(
                    NotableEvent(
                        type="round_cross",
                        severity="medium",
                        rate_type=slug,
                        headline=f"{name} crossed {boundary:.1f}%",
                        detail=f"Now at {cur:.2f}%, moved {direction} {boundary:.1f}%",
                    )
                )
                break

    return events


def _detect_spread_events(records: list[RateRecord]) -> list[NotableEvent]:
    if len(records) < 2:
        return []

    latest, previous = records[0], records[1]
    events: list[NotableEvent] = []

    ten_now = _parse_float(latest.treasury_10y)
    two_now = _parse_float(latest.treasury_2y)
    ten_prev = _parse_float(previous.treasury_10y)
    two_prev = _parse_float(previous.treasury_2y)

    if any(v is None for v in (ten_now, two_now, ten_prev, two_prev)):
        return events

    spread_now = ten_now - two_now  # type: ignore[operator]
    spread_prev = ten_prev - two_prev  # type: ignore[operator]

    if (spread_now >= 0) != (spread_prev >= 0):
        if spread_now < 0:
            events.append(
                NotableEvent(
                    type="spread_event",
                    severity="high",
                    rate_type=None,
                    headline="Yield curve inverted",
                    detail=f"10Y-2Y spread turned negative at {spread_now:+.2f}%",
                )
            )
        else:
            events.append(
                NotableEvent(
                    type="spread_event",
                    severity="high",
                    rate_type=None,
                    headline="Yield curve un-inverted",
                    detail=f"10Y-2Y spread turned positive at {spread_now:+.2f}%",
                )
            )

    spread_change_bps = abs(spread_now - spread_prev) * 100
    if spread_change_bps >= 5:
        direction = "widened" if spread_now > spread_prev else "narrowed"
        events.append(
            NotableEvent(
                type="spread_event",
                severity="medium",
                rate_type=None,
                headline=f"10Y-2Y spread {direction} {spread_change_bps:.0f}bps",
                detail=f"Now at {spread_now:+.2f}%",
            )
        )

    return events


def _detect_streaks(records: list[RateRecord]) -> list[NotableEvent]:
    if len(records) < 6:
        return []

    events: list[NotableEvent] = []

    for slug in KEY_RATES:
        streak = 0
        direction: Optional[str] = None

        for i in range(len(records) - 1):
            cur = _parse_float(getattr(records[i], slug))
            prev = _parse_float(getattr(records[i + 1], slug))
            if cur is None or prev is None:
                break

            diff = cur - prev
            if diff > 0:
                if direction == "up":
                    streak += 1
                elif direction is None:
                    direction = "up"
                    streak = 1
                else:
                    break
            elif diff < 0:
                if direction == "down":
                    streak += 1
                elif direction is None:
                    direction = "down"
                    streak = 1
                else:
                    break
            else:
                break

        if streak >= 5 and direction is not None:
            name = slug_to_display(slug)
            events.append(
                NotableEvent(
                    type="streak",
                    severity="low",
                    rate_type=slug,
                    headline=f"{name}: {streak}-day {direction} streak",
                    detail=f"Moved {direction} for {streak} consecutive days",
                )
            )

    return events


SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2}


async def compute_notable_events(
    session: AsyncSession,
) -> tuple[Optional[datetime.date], list[NotableEvent]]:
    """Return (date_of_latest_record, sorted_events)."""
    records = await get_recent_records(session, LOOKBACK_DAYS)
    if len(records) < 2:
        return (records[0].date if records else datetime.date.today()), []

    events: list[NotableEvent] = []
    events.extend(_detect_large_moves(records))
    events.extend(_detect_period_extremes(records))
    events.extend(_detect_round_crosses(records))
    events.extend(_detect_spread_events(records))
    events.extend(_detect_streaks(records))

    events.sort(key=lambda e: SEVERITY_ORDER.get(e.severity, 99))

    return records[0].date, events
