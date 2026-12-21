"""Lightweight embeddable widget endpoints.

Each endpoint returns a self-contained HTML page (no React, no build
step) that can be loaded in an iframe.  Data is queried server-side
so the embed has no CORS dependencies or loading spinners.
"""

import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from api.limiter import limiter
from db.crud import get_latest, get_series
from db.models import RATE_TYPES, RateRecord
from db.session import get_session

router = APIRouter(prefix="/embed", tags=["embed"])

# ── Theme tokens ─────────────────────────────────────────────────

THEMES = {
    "dark": {
        "bg": "#0c0e14",
        "card": "#13151d",
        "border": "#1e2130",
        "text": "#e2e4eb",
        "muted": "#6b7194",
        "accent": "#60a5fa",
        "negative": "#f87171",
        "grid": "#1e2130",
    },
    "light": {
        "bg": "#ffffff",
        "card": "#f8f9fb",
        "border": "#e2e4eb",
        "text": "#1a1c24",
        "muted": "#6b7194",
        "accent": "#3b82f6",
        "negative": "#ef4444",
        "grid": "#e2e4eb",
    },
}


def _slug_to_display(slug: str) -> str:
    import re

    _dur = re.compile(r"^(\d+)([a-z])$")
    parts = []
    for part in slug.split("_"):
        m = _dur.match(part)
        if m:
            parts.append(m.group(1) + m.group(2).upper())
        elif len(part) <= 2:
            parts.append(part.upper())
        else:
            parts.append(part.capitalize())
    return " ".join(parts)


def _format_rate(val: Optional[str]) -> str:
    if val is None:
        return "n/a"
    try:
        return f"{float(val):.2f}%"
    except (TypeError, ValueError):
        return "n/a"


def _parse_float(val: Optional[str]) -> Optional[float]:
    if val is None:
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


# ── Shared HTML helpers ──────────────────────────────────────────

_CREDIT = (
    '<a href="https://fedrate.dev" target="_blank" rel="noopener" '
    'style="color:{muted};text-decoration:none;font-size:10px">'
    "FedRate</a>"
)

_HEAD = """\
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*,*::before,*::after{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',
Roboto,sans-serif;background:{bg};color:{text}}}
</style>
"""


# ── Rate card ────────────────────────────────────────────────────


def _render_rate_card(
    name: str,
    value: Optional[str],
    date: Optional[datetime.date],
    theme: str,
) -> str:
    t = THEMES.get(theme, THEMES["dark"])
    date_str = date.strftime("%b %d, %Y") if date else ""
    return (
        _HEAD.format(**t)
        + f"""<title>{name}</title>
</head>
<body style="padding:12px">
<div style="background:{t['card']};border:1px solid {t['border']};
border-radius:8px;padding:16px;min-width:160px">
<div style="font-size:11px;color:{t['muted']};margin-bottom:4px">
{name}</div>
<div style="font-family:'SF Mono',Menlo,monospace;font-size:28px;
font-weight:600;color:{t['text']}">{_format_rate(value)}</div>
<div style="font-size:10px;color:{t['muted']};margin-top:4px">
{date_str}</div>
<div style="margin-top:8px">{_CREDIT.format(**t)}</div>
</div>
</body></html>"""
    )


@router.get("/rate/{rate_type}", response_class=HTMLResponse)
@limiter.limit("120/minute")
async def embed_rate(
    request: Request,
    rate_type: str,
    theme: str = Query("dark"),
    session: AsyncSession = Depends(get_session),
):
    """Embeddable rate card for a single rate type."""
    if rate_type not in RATE_TYPES:
        raise HTTPException(404, f"Unknown rate type: {rate_type!r}")
    record = await get_latest(session)
    value = getattr(record, rate_type, None) if record else None
    date = record.date if record else None
    name = _slug_to_display(rate_type)
    return HTMLResponse(
        content=_render_rate_card(name, value, date, theme),
        headers={"Cache-Control": "public, max-age=300"},
    )


# ── Chart ────────────────────────────────────────────────────────


def _svg_line(
    points: list[tuple[int, float]],
    width: int,
    height: int,
    color: str,
    grid_color: str,
) -> str:
    if not points:
        return ""
    vals = [p[1] for p in points]
    mn, mx = min(vals), max(vals)
    rng = mx - mn if mx != mn else 1.0
    pad = 24

    def sx(i: int) -> float:
        return pad + (width - 2 * pad) * i / max(len(points) - 1, 1)

    def sy(v: float) -> float:
        return pad + (height - 2 * pad) * (1 - (v - mn) / rng)

    # Grid lines
    grid = ""
    for frac in (0, 0.25, 0.5, 0.75, 1.0):
        y = pad + (height - 2 * pad) * frac
        label = f"{mx - frac * rng:.2f}"
        grid += (
            f'<line x1="{pad}" y1="{y:.1f}" x2="{width - pad}" '
            f'y2="{y:.1f}" stroke="{grid_color}" stroke-width="0.5"/>'
            f'<text x="{pad - 4}" y="{y:.1f}" fill="{grid_color}" '
            f'font-size="9" text-anchor="end" '
            f'dominant-baseline="middle">{label}</text>'
        )

    path = " ".join(
        f"{'M' if i == 0 else 'L'}{sx(i):.1f},{sy(v):.1f}"
        for i, (_, v) in enumerate(points)
    )
    return (
        f'<svg viewBox="0 0 {width} {height}" '
        f'xmlns="http://www.w3.org/2000/svg">'
        f"{grid}"
        f'<path d="{path}" fill="none" stroke="{color}" '
        f'stroke-width="1.5" stroke-linejoin="round"/>'
        f"</svg>"
    )


def _render_chart(
    name: str,
    data: list[dict],
    days: int,
    theme: str,
) -> str:
    t = THEMES.get(theme, THEMES["dark"])
    points: list[tuple[int, float]] = []
    for i, row in enumerate(data):
        v = _parse_float(row["value"])
        if v is not None:
            points.append((i, v))

    latest_val = _format_rate(data[-1]["value"]) if data else "n/a"
    svg = _svg_line(points, 380, 180, t["accent"], t["grid"])

    return (
        _HEAD.format(**t)
        + f"""<title>{name} — {days}d</title>
</head>
<body style="padding:12px">
<div style="background:{t['card']};border:1px solid {t['border']};
border-radius:8px;padding:16px">
<div style="display:flex;justify-content:space-between;
align-items:baseline;margin-bottom:8px">
<span style="font-size:12px;color:{t['muted']}">{name}
({days}d)</span>
<span style="font-family:monospace;font-size:16px;
font-weight:600">{latest_val}</span>
</div>
{svg}
<div style="margin-top:8px">{_CREDIT.format(**t)}</div>
</div>
</body></html>"""
    )


@router.get("/chart/{rate_type}", response_class=HTMLResponse)
@limiter.limit("120/minute")
async def embed_chart(
    request: Request,
    rate_type: str,
    days: int = Query(30, ge=7, le=365),
    theme: str = Query("dark"),
    session: AsyncSession = Depends(get_session),
):
    """Embeddable time-series chart for a single rate type."""
    if rate_type not in RATE_TYPES:
        raise HTTPException(404, f"Unknown rate type: {rate_type!r}")
    rows = await get_series(session, rate_type, days)
    rows = list(reversed(rows))
    name = _slug_to_display(rate_type)
    return HTMLResponse(
        content=_render_chart(name, rows, days, theme),
        headers={"Cache-Control": "public, max-age=300"},
    )


# ── Yield curve ──────────────────────────────────────────────────

_MATURITIES = [
    ("1M", "treasury_1m"),
    ("3M", "treasury_3m"),
    ("6M", "treasury_6m"),
    ("1Y", "treasury_1y"),
    ("2Y", "treasury_2y"),
    ("3Y", "treasury_3y"),
    ("5Y", "treasury_5y"),
    ("7Y", "treasury_7y"),
    ("10Y", "treasury_10y"),
    ("20Y", "treasury_20y"),
    ("30Y", "treasury_30y"),
]


def _svg_bars(
    bars: list[tuple[str, float]],
    width: int,
    height: int,
    accent: str,
    negative: str,
    grid_color: str,
    muted: str,
) -> str:
    if not bars:
        return ""
    vals = [b[1] for b in bars]
    mn, mx = min(vals), max(vals)
    rng = mx - mn if mx != mn else 1.0
    pad_top, pad_bot, pad_lr = 16, 32, 24
    usable_w = width - 2 * pad_lr
    usable_h = height - pad_top - pad_bot
    bar_w = usable_w / len(bars) * 0.7
    gap = usable_w / len(bars) * 0.3

    # Detect inversion: 3M > 10Y
    three_m = next((v for lbl, v in bars if lbl == "3M"), None)
    ten_y = next((v for lbl, v in bars if lbl == "10Y"), None)
    inverted = (
        three_m is not None
        and ten_y is not None
        and three_m > ten_y
    )
    fill = negative if inverted else accent

    out = ""
    for i, (label, val) in enumerate(bars):
        x = pad_lr + i * (bar_w + gap)
        h = usable_h * ((val - mn) / rng) if rng else usable_h * 0.5
        h = max(h, 2)
        y = pad_top + usable_h - h
        out += (
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{bar_w:.1f}" '
            f'height="{h:.1f}" rx="3" fill="{fill}"/>'
            f'<text x="{x + bar_w / 2:.1f}" '
            f'y="{height - pad_bot + 14:.1f}" '
            f'fill="{muted}" font-size="9" text-anchor="middle">'
            f"{label}</text>"
        )

    return (
        f'<svg viewBox="0 0 {width} {height}" '
        f'xmlns="http://www.w3.org/2000/svg">{out}</svg>'
    )


def _render_curve(
    record: Optional[RateRecord],
    theme: str,
) -> str:
    t = THEMES.get(theme, THEMES["dark"])
    bars: list[tuple[str, float]] = []
    if record:
        for label, field in _MATURITIES:
            v = _parse_float(getattr(record, field, None))
            if v is not None:
                bars.append((label, v))

    date_str = (
        record.date.strftime("%b %d, %Y") if record else ""
    )
    svg = _svg_bars(
        bars, 460, 220, t["accent"], t["negative"],
        t["grid"], t["muted"],
    )

    return (
        _HEAD.format(**t)
        + f"""<title>Yield Curve</title>
</head>
<body style="padding:12px">
<div style="background:{t['card']};border:1px solid {t['border']};
border-radius:8px;padding:16px">
<div style="display:flex;justify-content:space-between;
align-items:baseline;margin-bottom:8px">
<span style="font-size:12px;color:{t['muted']}">
Yield Curve — {date_str}</span>
</div>
{svg}
<div style="margin-top:8px">{_CREDIT.format(**t)}</div>
</div>
</body></html>"""
    )


@router.get("/curve", response_class=HTMLResponse)
@limiter.limit("120/minute")
async def embed_curve(
    request: Request,
    theme: str = Query("dark"),
    session: AsyncSession = Depends(get_session),
):
    """Embeddable yield-curve bar chart."""
    record = await get_latest(session)
    return HTMLResponse(
        content=_render_curve(record, theme),
        headers={"Cache-Control": "public, max-age=300"},
    )
