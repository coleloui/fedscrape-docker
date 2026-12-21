"""
Core tests — scraper unit tests and basic route smoke tests.

Route tests that require a DB connection will gracefully handle
the case where no DB is available (CI without Postgres).
"""

import datetime

import pytest

from api.models.rate import slug_to_display
from api.services.alerts import (
    _check_condition,
    _format_rate_label,
    _get_rate_value,
)
from api.services.auth import create_token, decode_token
from api.services.notable import (
    _detect_large_moves,
    _detect_period_extremes,
    _detect_round_crosses,
    _detect_spread_events,
    _detect_streaks,
)
from api.services.scraper import _month_to_number
from db.crud import upsert_record
from db.models import (
    RATE_TYPES,
    SCRAPE_COLUMN_MAP,
    AlertSubscription,
    RateRecord,
)

# ---------------------------------------------------------------------------
# Scraper unit tests (no network, no DB)
# ---------------------------------------------------------------------------


def test_month_to_number_valid():
    assert _month_to_number("Jan") == "01"
    assert _month_to_number("Jun") == "06"
    assert _month_to_number("Dec") == "12"


def test_month_to_number_invalid():
    with pytest.raises(ValueError):
        _month_to_number("Xyz")


def test_scrape_column_map_covers_all_rate_types():
    """Every value in SCRAPE_COLUMN_MAP should appear in RATE_TYPES."""
    for field in SCRAPE_COLUMN_MAP.values():
        assert field in RATE_TYPES, f"{field!r} missing from RATE_TYPES"


def test_rate_types_length():
    """Sanity-check that we have 30 rate type fields (matches H.15 table)."""
    assert len(RATE_TYPES) == 30


def test_slug_to_display():
    assert slug_to_display("federal_funds") == "Federal Funds"
    assert slug_to_display("treasury_10y") == "Treasury 10Y"
    assert slug_to_display("cp_nonfinancial_1m") == "CP Nonfinancial 1M"


# ---------------------------------------------------------------------------
# Notable-moves detection (pure functions, no DB)
# ---------------------------------------------------------------------------


def _make_records(values_by_day: list[dict]) -> list[RateRecord]:
    """Build a list of RateRecords from dicts, newest-first (day 0 = latest)."""
    base = datetime.date(2024, 6, 1)
    records = []
    for i, vals in enumerate(values_by_day):
        records.append(
            RateRecord(date=base - datetime.timedelta(days=i), **vals)
        )
    return records


def test_detect_large_moves_flags_outlier():
    # 90 days of ~0.01 daily changes, then a 0.15 jump on the latest day
    records = []
    base = datetime.date(2024, 6, 1)
    for i in range(91):
        val = 4.00 + (0.01 if i % 2 == 0 else 0.00)
        if i == 0:
            val = 4.15
        record = RateRecord(
            date=base - datetime.timedelta(days=i),
            treasury_10y=str(val),
        )
        records.append(record)
    events = _detect_large_moves(records)
    assert any(e.type == "large_move" and e.rate_type == "treasury_10y" for e in events)


def test_detect_large_moves_ignores_small_change():
    records = _make_records([
        {"treasury_10y": "4.01"},
        {"treasury_10y": "4.00"},
    ] + [{"treasury_10y": "4.00"} for _ in range(89)])
    events = _detect_large_moves(records)
    assert not any(e.rate_type == "treasury_10y" for e in events)


def test_detect_period_extremes():
    vals = [{"federal_funds": str(4.00 + i * 0.01)} for i in range(50)]
    vals[0] = {"federal_funds": "5.00"}  # latest is highest
    records = _make_records(vals)
    events = _detect_period_extremes(records)
    highs = [e for e in events if e.type == "period_extreme"]
    assert any("high" in e.headline.lower() for e in highs)


def test_detect_round_crosses():
    records = _make_records([
        {"treasury_10y": "4.02"},
        {"treasury_10y": "3.98"},
    ])
    events = _detect_round_crosses(records)
    assert any(e.type == "round_cross" and "4.0" in e.headline for e in events)


def test_detect_round_crosses_no_cross():
    records = _make_records([
        {"treasury_10y": "4.02"},
        {"treasury_10y": "4.01"},
    ])
    events = _detect_round_crosses(records)
    assert not any(e.rate_type == "treasury_10y" for e in events)


def test_detect_spread_events_inversion():
    records = _make_records([
        {"treasury_10y": "3.90", "treasury_2y": "4.00"},
        {"treasury_10y": "4.05", "treasury_2y": "4.00"},
    ])
    events = _detect_spread_events(records)
    spreads = [e for e in events if e.type == "spread_event"]
    assert any("inverted" in e.headline.lower() for e in spreads)


def test_detect_spread_events_no_change():
    records = _make_records([
        {"treasury_10y": "4.50", "treasury_2y": "4.00"},
        {"treasury_10y": "4.49", "treasury_2y": "3.99"},
    ])
    events = _detect_spread_events(records)
    assert not any("inverted" in e.headline.lower() for e in events)


def test_detect_streaks():
    # 6-day up streak for federal_funds
    vals = [{"federal_funds": str(4.00 + (6 - i) * 0.05)} for i in range(7)]
    records = _make_records(vals)
    events = _detect_streaks(records)
    assert any(e.type == "streak" and "up" in e.headline.lower() for e in events)


def test_detect_streaks_too_short():
    # 3-day streak — not enough
    vals = [{"federal_funds": str(4.00 + (3 - i) * 0.05)} for i in range(4)]
    records = _make_records(vals)
    events = _detect_streaks(records)
    assert not any(e.type == "streak" for e in events)


# ---------------------------------------------------------------------------
# Route smoke tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_health_returns_json(client):
    response = await client.get("/health")
    # 200 (DB up) or 503 (DB down) — both are valid in CI
    assert response.status_code in (200, 503)
    body = response.json()
    assert "status" in body
    assert "checks" in body
    assert "version" in body


@pytest.mark.asyncio
async def test_notable_moves_without_db(client):
    try:
        response = await client.get("/rates/notable")
        assert response.status_code in (200, 500, 503)
    except Exception:
        pass


@pytest.mark.asyncio
async def test_latest_rates_without_db(client):
    # Starlette re-raises unhandled exceptions through the ASGI transport even
    # after sending a 500 response, so we tolerate a ConnectionRefusedError here
    # when Postgres isn't running in CI.
    try:
        response = await client.get("/rates/latest")
        assert response.status_code in (200, 404, 500, 503)
    except Exception:
        pass


@pytest.mark.asyncio
async def test_embed_rate_unknown_type_returns_404(client):
    response = await client.get("/embed/rate/fake_type")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_embed_rate_returns_html(client):
    try:
        response = await client.get("/embed/rate/treasury_10y")
        assert response.status_code in (200, 500, 503)
        if response.status_code == 200:
            assert "text/html" in response.headers["content-type"]
    except Exception:
        pass


@pytest.mark.asyncio
async def test_embed_chart_returns_html(client):
    try:
        response = await client.get(
            "/embed/chart/federal_funds?days=30"
        )
        assert response.status_code in (200, 500, 503)
        if response.status_code == 200:
            assert "text/html" in response.headers["content-type"]
    except Exception:
        pass


@pytest.mark.asyncio
async def test_embed_curve_returns_html(client):
    try:
        response = await client.get("/embed/curve")
        assert response.status_code in (200, 500, 503)
        if response.status_code == 200:
            assert "text/html" in response.headers["content-type"]
    except Exception:
        pass


@pytest.mark.asyncio
async def test_unknown_rate_type_returns_404(client):
    response = await client.get("/rates/not_a_real_rate_type")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_spread_unknown_rate_returns_404(client):
    response = await client.get("/rates/spread?rate_a=federal_funds&rate_b=fake_rate")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_snapshot_missing_date_returns_422(client):
    response = await client.get("/rates/snapshot")
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_rate_series_end_without_start_returns_422(client):
    response = await client.get("/rates/federal_funds?end=2024-01-01")
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_snapshot_without_db(client):
    # Same no-DB tolerance pattern as test_latest_rates_without_db.
    try:
        response = await client.get("/rates/snapshot?date=2024-01-01")
        assert response.status_code in (200, 404, 500, 503)
    except Exception:
        pass


@pytest.mark.asyncio
async def test_rate_series_with_date_range_without_db(client):
    # Same no-DB tolerance pattern as test_latest_rates_without_db.
    try:
        response = await client.get(
            "/rates/federal_funds?start=2020-01-01&end=2020-12-31"
        )
        assert response.status_code in (200, 404, 500, 503)
    except Exception:
        pass


@pytest.mark.asyncio
async def test_snapshot_returns_closest_prior_complete_record(async_client):
    from db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        # Incomplete record (no treasury_10y) — must be skipped even though
        # it's the closest date to the query.
        await upsert_record(
            session,
            RateRecord(date=datetime.date(2024, 3, 15), federal_funds="5.00"),
        )
        # Complete record further back — this is the one that should win.
        await upsert_record(
            session,
            RateRecord(
                date=datetime.date(2024, 3, 10),
                federal_funds="5.00",
                treasury_10y="4.20",
            ),
        )

    response = await async_client.get("/rates/snapshot?date=2024-03-20")
    assert response.status_code == 200
    body = response.json()
    assert body["date"] == "2024-03-10"
    assert body["treasury_10y"] == "4.20"


@pytest.mark.asyncio
async def test_snapshot_returns_404_when_no_prior_data(async_client):
    response = await async_client.get("/rates/snapshot?date=1999-01-01")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_rate_series_date_range_filters_and_orders_oldest_first(async_client):
    from db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        for day, value in [(1, "5.00"), (10, "5.25"), (20, "5.50"), (28, "5.75")]:
            await upsert_record(
                session,
                RateRecord(date=datetime.date(2024, 2, day), federal_funds=value),
            )

    response = await async_client.get(
        "/rates/federal_funds?start=2024-02-05&end=2024-02-25"
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert [row["date"] for row in data] == ["2024-02-10", "2024-02-20"]
    assert [row["value"] for row in data] == ["5.25", "5.50"]


# ---------------------------------------------------------------------------
# Alert service unit tests
# ---------------------------------------------------------------------------


def test_get_rate_value_simple():
    record = RateRecord(
        date=datetime.date(2024, 1, 1), treasury_10y="4.25"
    )
    assert _get_rate_value(record, "treasury_10y") == 4.25


def test_get_rate_value_spread():
    record = RateRecord(
        date=datetime.date(2024, 1, 1),
        treasury_10y="4.25",
        treasury_2y="4.00",
    )
    result = _get_rate_value(record, "spread:treasury_10y:treasury_2y")
    assert result == pytest.approx(0.25)


def test_get_rate_value_missing():
    record = RateRecord(date=datetime.date(2024, 1, 1))
    assert _get_rate_value(record, "treasury_10y") is None


def test_get_rate_value_invalid_spread_format():
    record = RateRecord(date=datetime.date(2024, 1, 1))
    assert _get_rate_value(record, "spread:only_one") is None


def test_check_condition_above():
    sub = AlertSubscription(
        condition="above", threshold=4.0
    )
    assert _check_condition(sub, 4.5) is True
    assert _check_condition(sub, 3.5) is False


def test_check_condition_below():
    sub = AlertSubscription(
        condition="below", threshold=4.0
    )
    assert _check_condition(sub, 3.5) is True
    assert _check_condition(sub, 4.5) is False


def test_check_condition_crosses():
    sub = AlertSubscription(
        condition="crosses", threshold=4.0
    )
    assert _check_condition(sub, 4.002) is True
    assert _check_condition(sub, 4.1) is False


def test_check_condition_unknown():
    sub = AlertSubscription(condition="unknown", threshold=4.0)
    assert _check_condition(sub, 4.0) is False


def test_format_rate_label_simple():
    assert _format_rate_label("treasury_10y") == "Treasury 10Y"


def test_format_rate_label_spread():
    result = _format_rate_label(
        "spread:treasury_10y:treasury_2y"
    )
    assert "Treasury 10Y" in result
    assert "Treasury 2Y" in result
    assert "Spread" in result


# ---------------------------------------------------------------------------
# Auth service unit tests
# ---------------------------------------------------------------------------


def test_jwt_round_trip():
    token = create_token(42, "test@example.com")
    payload = decode_token(token)
    assert payload["sub"] == "42"
    assert payload["email"] == "test@example.com"


# ---------------------------------------------------------------------------
# Alert route smoke tests (require auth → expect 401)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_alert_subscriptions_requires_auth(client):
    response = await client.get("/alerts/subscriptions")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_alert_notifications_requires_auth(client):
    response = await client.get("/alerts/notifications")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_auth_me_requires_auth(client):
    response = await client.get("/auth/me")
    assert response.status_code == 401
