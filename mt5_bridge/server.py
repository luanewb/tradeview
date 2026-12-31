from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import threading
import time
from typing import Any, Literal

from fastapi import Body, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import MetaTrader5 as mt5
from pydantic import BaseModel
import uvicorn

BRIDGE_HOST = os.getenv("MT5_BRIDGE_HOST", "127.0.0.1")
BRIDGE_PORT = int(os.getenv("MT5_BRIDGE_PORT", "8765"))
DEFAULT_MT5_TERMINAL_PATH = r"C:\Program Files\FTMO Global Markets MT5 Terminal\terminal64.exe"
MT5_TERMINAL_PATH = (os.getenv("MT5_TERMINAL_PATH") or DEFAULT_MT5_TERMINAL_PATH).strip()

app = FastAPI(title="TradeView MT5 Local Bridge", version="1.0.30")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

mt5_lock = threading.Lock()

# Canonical -> MT5 candidate symbol names in priority order
CANONICAL_ALIASES: dict[str, list[str]] = {
    "XAUUSD": ["XAUUSD", "XAUUSD.cash", "GOLD", "XAUUSDm", "XAUUSD.a", "XAUUSDc"],
    "GOLD": ["XAUUSD", "XAUUSD.cash", "GOLD", "XAUUSDm", "XAUUSD.a", "XAUUSDc"],
    "XAGUSD": ["XAGUSD", "XAGUSD.cash", "SILVER", "XAGUSDm"],
    "SILVER": ["XAGUSD", "XAGUSD.cash", "SILVER", "XAGUSDm"],
    "XPTUSD": ["XPTUSD", "XPTUSD.cash"],
    "XPDUSD": ["XPDUSD", "XPDUSD.cash"],
    "COPPER": ["XCUUSD", "COPPER", "COPPER.cash", "XCUUSD.cash"],
    "USOIL": ["USOIL", "USOIL.cash", "WTI", "WTI.cash", "XTIUSD", "USOILm"],
    "WTI": ["USOIL", "USOIL.cash", "WTI", "WTI.cash", "XTIUSD", "USOILm"],
    "UKOIL": ["UKOIL", "UKOIL.cash", "BRENT", "BRENT.cash", "XBRUSD", "UKOILm"],
    "BRENT": ["UKOIL", "UKOIL.cash", "BRENT", "BRENT.cash", "XBRUSD", "UKOILm"],
    "NGAS": ["NATGAS.cash", "NATGAS", "XNGUSD", "NGAS"],
    "HOIL": ["HEATOIL.c", "HEATOIL.cash", "HEATOIL", "HOIL"],
    "DXY": ["DXY", "DXY.cash", "USDX", "USDX.cash"],
    "SPX": ["US500.cash", "US500", "SPX500", "SP500", "SPX"],
    "SP500": ["US500.cash", "US500", "SPX500", "SP500", "SPX"],
    "US500": ["US500.cash", "US500", "SPX500", "SP500", "SPX"],
    "NDX": ["US100.cash", "US100", "NAS100", "NAS100.cash", "USTEC", "NDX"],
    "NAS100": ["US100.cash", "US100", "NAS100", "NAS100.cash", "USTEC", "NDX"],
    "US100": ["US100.cash", "US100", "NAS100", "NAS100.cash", "USTEC", "NDX"],
    "DJI": ["US30.cash", "US30", "DJ30", "WS30", "DJI"],
    "US30": ["US30.cash", "US30", "DJ30", "WS30", "DJI"],
    "RUT": ["US2000.cash", "US2000", "RUT"],
    "US2000": ["US2000.cash", "US2000", "RUT"],
    "GER40": ["GER40.cash", "GER40", "DE40", "DAX40"],
    "DAX": ["GER40.cash", "GER40", "DE40", "DAX40"],
    "UK100": ["UK100.cash", "UK100", "FTSE100"],
    "JP225": ["JP225.cash", "JP225", "JPN225"],
    "HK50": ["HK50.cash", "HK50"],
    "AUS200": ["AUS200.cash", "AUS200"],
    "EU50": ["EU50.cash", "EU50"],
    "FRA40": ["FRA40.cash", "FRA40"],
    "SPN35": ["SPN35.cash", "SPN35"],
}

SUFFIX_FALLBACKS = [".cash", ".c", "m", ".a", "c", ".pro", ".raw", ".i"]

INTERVAL_MAP: dict[str, tuple[int, int]] = {
    "1m": (mt5.TIMEFRAME_M1, 0),
    "3m": (mt5.TIMEFRAME_M3, 0),
    "5m": (mt5.TIMEFRAME_M5, 0),
    "15m": (mt5.TIMEFRAME_M15, 0),
    "30m": (mt5.TIMEFRAME_M30, 0),
    "1h": (mt5.TIMEFRAME_H1, 0),
    "2h": (mt5.TIMEFRAME_H2, 0),
    "4h": (mt5.TIMEFRAME_H4, 0),
    "6h": (mt5.TIMEFRAME_H6, 0),
    "12h": (mt5.TIMEFRAME_H12, 0),
    "1d": (mt5.TIMEFRAME_D1, 0),
    "3d": (mt5.TIMEFRAME_D1, 259200),
    "1w": (mt5.TIMEFRAME_W1, 0),
    "1M": (mt5.TIMEFRAME_MN1, 0),
}

_COMMON_FOREX_CODES = {
    "EUR", "GBP", "USD", "JPY", "CHF", "AUD", "CAD", "NZD",
    "SEK", "NOK", "PLN", "MXN", "ZAR", "TRY", "SGD", "HKD", "CNH", "CZK", "HUF",
}

_cache_lock = threading.Lock()
_catalog_cache: dict[str, Any] = {
    "ts": 0.0,
    "symbols": [],
    "by_upper": {},
    "aliases": {},
    "server": None,
    "company": None,
    "terminalPath": None,
}
OFFSET_STORE_PATH = Path(__file__).resolve().parent.parent / "data" / "mt5-broker-offsets.json"
_persisted_offsets: dict[str, int] | None = None

_offset_cache: dict[str, Any] = {
    "ts": 0.0,
    "offset": 0,
    "has_value": False,
    "server": None,
    "last_probe_tick": None,
    "last_probe_wall": 0.0,
}


def _load_persisted_offsets() -> dict[str, int]:
    global _persisted_offsets
    if _persisted_offsets is not None:
        return _persisted_offsets
    loaded: dict[str, int] = {}
    try:
        if OFFSET_STORE_PATH.exists():
            raw = json.loads(OFFSET_STORE_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k, v in raw.items():
                    if isinstance(k, str) and k.strip():
                        try:
                            off = int(v)
                            if -12 * 3600 <= off <= 14 * 3600 and off % 3600 == 0:
                                loaded[k.strip()] = off
                        except (TypeError, ValueError):
                            pass
    except Exception:
        pass
    _persisted_offsets = loaded
    return _persisted_offsets


def _save_persisted_offset(server_name: str, offset: int) -> None:
    if not server_name or not server_name.strip():
        return
    key = server_name.strip()
    store = _load_persisted_offsets()
    if store.get(key) == offset:
        return
    store[key] = offset
    try:
        OFFSET_STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = OFFSET_STORE_PATH.with_suffix(".json.tmp")
        tmp_path.write_text(json.dumps(store, indent=2, sort_keys=True), encoding="utf-8")
        tmp_path.replace(OFFSET_STORE_PATH)
    except Exception:
        pass


def _classify_symbol(name: str, path: str) -> tuple[str, bool]:
    p_low = (path or "").lower()
    n_up = name.upper()
    is_crypto = "crypto" in p_low
    if is_crypto:
        return ("crypto", True)

    if "forex" in p_low or "\\fx" in p_low or p_low.startswith("fx"):
        return ("forex", False)

    if (
        any(k in p_low for k in ("metal", "commodit", "energ", "oil", "gas"))
        or any(k in n_up for k in ("XAU", "XAG", "XPT", "XPD", "XCU", "USOIL", "UKOIL", "NATGAS", "HEATOIL", "BRENT", "WTI"))
    ):
        return ("commodities", False)

    if (
        any(k in p_low for k in ("cash cfd", "cash ii", "cash iii", "index", "indices", "indicies"))
        or any(
            k in n_up
            for k in (
                "US100", "US500", "US30", "US2000", "GER40", "UK100", "JP225",
                "HK50", "AUS200", "EU50", "FRA40", "SPN35", "N25", "DXY", "USDX",
                "NAS100", "SPX500", "DE40",
            )
        )
    ):
        return ("indices", False)

    if len(n_up) == 6 and n_up[:3] in _COMMON_FOREX_CODES and n_up[3:] in _COMMON_FOREX_CODES:
        return ("forex", False)

    return ("stocks", False)


def _rebuild_catalog_locked() -> None:
    raw_syms = mt5.symbols_get() or []
    symbols_out: list[dict[str, Any]] = []
    by_upper: dict[str, dict[str, Any]] = {}

    for s in raw_syms:
        name = s.name
        path = getattr(s, "path", "") or ""
        desc = getattr(s, "description", "") or name
        digits = int(getattr(s, "digits", 2) or 2)
        visible = bool(getattr(s, "visible", False))
        category, is_crypto = _classify_symbol(name, path)
        entry = {
            "name": name,
            "description": desc,
            "path": path,
            "category": category,
            "isCrypto": is_crypto,
            "digits": digits,
            "visible": visible,
        }
        symbols_out.append(entry)
        by_upper[name.upper()] = entry

    aliases: dict[str, str] = {}
    # Pre-compute canonical aliases (non-crypto only)
    for canon, candidates in CANONICAL_ALIASES.items():
        for cand in candidates:
            hit = by_upper.get(cand.upper())
            if hit and not hit["isCrypto"]:
                aliases[canon.upper()] = hit["name"]
                break

    # Also register exact non-crypto names and base names without suffix (e.g. GER40.cash -> GER40 if unused)
    for entry in symbols_out:
        if entry["isCrypto"]:
            continue
        up = entry["name"].upper()
        aliases[up] = entry["name"]
        for suf in (".CASH", ".C"):
            if up.endswith(suf):
                base = up[: -len(suf)]
                if base and base not in aliases:
                    aliases[base] = entry["name"]

    ti = mt5.terminal_info()
    ai = mt5.account_info()
    with _cache_lock:
        _catalog_cache["ts"] = time.time()
        _catalog_cache["symbols"] = symbols_out
        _catalog_cache["by_upper"] = by_upper
        _catalog_cache["aliases"] = aliases
        _catalog_cache["company"] = getattr(ti, "company", None) if ti else None
        _catalog_cache["server"] = getattr(ai, "server", None) if ai else None
        _catalog_cache["terminalPath"] = getattr(ti, "path", None) if ti else None


def _initialize_mt5_locked() -> bool:
    if MT5_TERMINAL_PATH and Path(MT5_TERMINAL_PATH).exists():
        return bool(mt5.initialize(path=MT5_TERMINAL_PATH))
    return bool(mt5.initialize())


def ensure_mt5(force_catalog: bool = False) -> bool:
    with mt5_lock:
        ti = mt5.terminal_info()
        need_rebuild = force_catalog or (time.time() - _catalog_cache["ts"] > 60.0)
        if ti is None:
            if not _initialize_mt5_locked():
                return False
            need_rebuild = True
        if need_rebuild or not _catalog_cache["symbols"]:
            _rebuild_catalog_locked()
        return True


def get_broker_utc_offset_locked() -> int:
    now = time.time()
    server_name = _catalog_cache.get("server")
    if not server_name:
        ai = mt5.account_info()
        server_name = getattr(ai, "server", None) if ai else None

    if _offset_cache["has_value"] and _offset_cache["server"] == server_name:
        known_offset: int | None = int(_offset_cache["offset"])
    else:
        persisted = _load_persisted_offsets()
        known_offset = int(persisted[server_name]) if (server_name and server_name in persisted) else None

    if (
        _offset_cache["has_value"]
        and _offset_cache["server"] == server_name
        and (now - _offset_cache["ts"] < 60.0)
    ):
        return int(_offset_cache["offset"])

    ti = mt5.terminal_info()
    if ti is None or not getattr(ti, "connected", False):
        return known_offset if known_offset is not None else 0

    by_upper: dict[str, dict[str, Any]] = _catalog_cache["by_upper"]
    probe_names: list[str] = []
    for preferred in ("BTCUSD", "ETHUSD", "XAUUSD", "EURUSD"):
        if preferred in by_upper:
            sym_name = by_upper[preferred]["name"]
            if preferred in ("BTCUSD", "ETHUSD"):
                _select_symbol_locked(sym_name)
            probe_names.append(sym_name)
    for entry in _catalog_cache["symbols"]:
        if entry["visible"] and entry["name"] not in probe_names:
            probe_names.append(entry["name"])
            if len(probe_names) >= 24:
                break

    best_tick_time: float | None = None
    now_utc = time.time()

    for sym_name in probe_names:
        tick = mt5.symbol_info_tick(sym_name)
        if tick is None or not getattr(tick, "time", 0):
            continue
        t_sec = float(tick.time)
        if abs(t_sec - now_utc) >= 18 * 3600:
            continue
        if best_tick_time is None or t_sec > best_tick_time:
            best_tick_time = t_sec

    if best_tick_time is not None:
        raw_diff = best_tick_time - now_utc
        nearest_hour = int(round(raw_diff / 3600.0) * 3600)
        residual = abs(raw_diff - nearest_hour)

        prev_tick = _offset_cache["last_probe_tick"]
        prev_wall = _offset_cache["last_probe_wall"]
        tick_advancing = (
            prev_tick is not None
            and best_tick_time > prev_tick
            and (now_utc - prev_wall) > 0
            and abs((best_tick_time - prev_tick) - (now_utc - prev_wall)) <= 30.0
        )
        _offset_cache["last_probe_tick"] = best_tick_time
        _offset_cache["last_probe_wall"] = now_utc

        valid_candidate = (-12 * 3600 <= nearest_hour <= 14 * 3600) and (residual <= 120.0)
        if valid_candidate and (
            known_offset is None
            or abs(nearest_hour - known_offset) <= 3600
            or tick_advancing
        ):
            _offset_cache["offset"] = nearest_hour
            _offset_cache["ts"] = now
            _offset_cache["has_value"] = True
            _offset_cache["server"] = server_name
            if server_name:
                _save_persisted_offset(server_name, nearest_hour)
            return nearest_hour

    if known_offset is not None:
        _offset_cache["offset"] = known_offset
        _offset_cache["ts"] = now - 50.0
        _offset_cache["has_value"] = True
        _offset_cache["server"] = server_name
        return known_offset

    return 0


def resolve_mt5_symbol_locked(requested: str, allow_crypto_exact: bool = True) -> str | None:
    req = (requested or "").strip()
    if not req:
        return None
    req_up = req.upper()
    by_upper: dict[str, dict[str, Any]] = _catalog_cache["by_upper"]

    # 1. Exact case-insensitive match
    if req_up in by_upper:
        hit = by_upper[req_up]
        if not hit["isCrypto"] or allow_crypto_exact:
            return hit["name"]
        return None

    # 2. Explicit canonical alias map (skip crypto)
    candidates = CANONICAL_ALIASES.get(req_up)
    if candidates:
        for cand in candidates:
            hit = by_upper.get(cand.upper())
            if hit and not hit["isCrypto"]:
                return hit["name"]

    # 3. Suffix fallback (skip crypto)
    for suf in SUFFIX_FALLBACKS:
        hit = by_upper.get((req_up + suf).upper())
        if hit and not hit["isCrypto"]:
            return hit["name"]

    return None


def _select_symbol_locked(mt5_sym: str) -> bool:
    info = mt5.symbol_info(mt5_sym)
    if info is None:
        return False
    if not info.visible:
        return bool(mt5.symbol_select(mt5_sym, True))
    return True


CALENDAR_TIMEFRAMES = {mt5.TIMEFRAME_D1, mt5.TIMEFRAME_W1, mt5.TIMEFRAME_MN1}


def _effective_candle_utc_offset(tf: int, utc_offset: int) -> int:
    # Calendar-anchored bars (D1/W1/MN1) already represent broker calendar dates at 00:00:00.
    # Subtracting a positive broker UTC offset (e.g. UTC+2/+3) shifts them into the previous
    # UTC day/month (e.g. Dec 1 00:00 -> Nov 30 22:00 UTC). Keep them anchored at 00:00:00 UTC.
    if tf in CALENDAR_TIMEFRAMES:
        return 0
    return utc_offset


def _rates_to_candles(
    rates: Any,
    utc_offset: int,
    agg_seconds: int = 0,
    max_time: int | None = None,
) -> list[dict[str, Any]]:
    if rates is None or len(rates) == 0:
        return []
    dedup: dict[int, dict[str, Any]] = {}
    for r in rates:
        t = int(r["time"]) - utc_offset
        if max_time is not None and t > max_time:
            continue
        o = float(r["open"])
        h = float(r["high"])
        l = float(r["low"])
        c = float(r["close"])
        v = int(r["tick_volume"])
        dedup[t] = {
            "time": t,
            "open": o,
            "high": h,
            "low": l,
            "close": c,
            "volume": v,
        }
    raw = [dedup[k] for k in sorted(dedup.keys())]
    if agg_seconds <= 0:
        return raw

    bucketed: dict[int, dict[str, Any]] = {}
    for bar in raw:
        bt = (bar["time"] // agg_seconds) * agg_seconds
        cur = bucketed.get(bt)
        if cur is None:
            bucketed[bt] = {
                "time": bt,
                "open": bar["open"],
                "high": bar["high"],
                "low": bar["low"],
                "close": bar["close"],
                "volume": bar["volume"],
            }
        else:
            cur["high"] = max(cur["high"], bar["high"])
            cur["low"] = min(cur["low"], bar["low"])
            cur["close"] = bar["close"]
            cur["volume"] += bar["volume"]
    return [bucketed[k] for k in sorted(bucketed.keys())]


def _tick_price(tick: Any) -> float | None:
    if tick is None:
        return None
    bid = float(getattr(tick, "bid", 0.0) or 0.0)
    last = float(getattr(tick, "last", 0.0) or 0.0)
    ask = float(getattr(tick, "ask", 0.0) or 0.0)
    if bid > 0:
        return bid
    if last > 0:
        return last
    if ask > 0:
        return ask
    return None


def _build_ticker_locked(canonical: str, mt5_sym: str, d1_bar: Any = None) -> dict[str, Any] | None:
    tick = mt5.symbol_info_tick(mt5_sym)
    price = _tick_price(tick)
    if d1_bar is None:
        rates = mt5.copy_rates_from_pos(mt5_sym, mt5.TIMEFRAME_D1, 0, 1)
        if rates is not None and len(rates) > 0:
            d1_bar = rates[-1]
    if price is None:
        if d1_bar is not None:
            price = float(d1_bar["close"])
        else:
            return None

    daily_open = float(d1_bar["open"]) if d1_bar is not None else price
    daily_high = float(d1_bar["high"]) if d1_bar is not None else price
    daily_low = float(d1_bar["low"]) if d1_bar is not None else price
    volume = int(d1_bar["tick_volume"]) if d1_bar is not None else 0

    price_change = price - daily_open
    pct = (price_change / daily_open * 100.0) if daily_open > 0 else 0.0
    return {
        "symbol": canonical,
        "mt5Symbol": mt5_sym,
        "price": price,
        "priceChange": price_change,
        "priceChangePercent": pct,
        "highPrice": max(daily_high, price),
        "lowPrice": min(daily_low, price),
        "volume": volume,
        "quoteVolume": volume * price,
        "updatedAt": int(time.time() * 1000),
    }


def _health_snapshot() -> dict[str, Any]:
    ok = ensure_mt5()
    if not ok:
        return {
            "connected": False,
            "server": None,
            "company": None,
            "terminalPath": None,
            "utcOffsetSec": 0,
            "symbolCount": 0,
            "login": None,
            "currency": None,
            "tradeMode": None,
            "tradeAllowed": False,
        }
    with mt5_lock:
        offset = get_broker_utc_offset_locked()
        ti = mt5.terminal_info()
        ai = mt5.account_info()
        trade_allowed = bool(
            ti
            and getattr(ti, "connected", False)
            and getattr(ti, "trade_allowed", False)
            and ai
            and getattr(ai, "trade_allowed", False)
            and getattr(ai, "trade_expert", False)
        )
        login = int(getattr(ai, "login", 0)) if ai else None
        currency = getattr(ai, "currency", None) if ai else None
        trade_mode = _trade_mode_label(getattr(ai, "trade_mode", 0)) if ai else None
    with _cache_lock:
        return {
            "connected": True,
            "server": _catalog_cache["server"],
            "company": _catalog_cache["company"],
            "terminalPath": _catalog_cache.get("terminalPath"),
            "utcOffsetSec": offset,
            "symbolCount": len(_catalog_cache["symbols"]),
            "login": login,
            "currency": currency,
            "tradeMode": trade_mode,
            "tradeAllowed": trade_allowed,
        }


MAGIC_MANUAL = 202601
MAGIC_BOT = 202602

_MT5_RETCODE_LABELS: dict[int, str] = {
    10004: "Requote",
    10006: "Request rejected by broker",
    10007: "Request canceled by trader",
    10008: "Order placed",
    10009: "Done",
    10010: "Partial fill",
    10011: "Request processing error",
    10012: "Request timeout",
    10013: "Invalid request",
    10014: "Invalid volume (lot size)",
    10015: "Invalid price",
    10016: "Invalid SL/TP stops level",
    10017: "Trading disabled for this symbol",
    10018: "Market is closed",
    10019: "Not enough money / free margin",
    10020: "Prices changed",
    10021: "No quotes available",
    10022: "Invalid order expiration",
    10023: "Order state changed",
    10024: "Too frequent requests",
    10025: "No changes in request",
    10026: "AutoTrading disabled by broker server",
    10027: "AutoTrading (Algo Trading) disabled in MT5 terminal",
    10028: "Request locked for processing",
    10029: "Order or position frozen",
    10030: "Unsupported order filling mode",
    10031: "No connection with trade server",
    10032: "Allowed only for live accounts",
    10033: "Pending orders limit reached",
    10034: "Volume limit reached for symbol",
    10035: "Invalid or prohibited order type",
    10036: "Position already closed",
}

_ORDER_TYPE_LABELS: dict[int, str] = {
    mt5.ORDER_TYPE_BUY: "BUY",
    mt5.ORDER_TYPE_SELL: "SELL",
    mt5.ORDER_TYPE_BUY_LIMIT: "BUY_LIMIT",
    mt5.ORDER_TYPE_SELL_LIMIT: "SELL_LIMIT",
    mt5.ORDER_TYPE_BUY_STOP: "BUY_STOP",
    mt5.ORDER_TYPE_SELL_STOP: "SELL_STOP",
    mt5.ORDER_TYPE_BUY_STOP_LIMIT: "BUY_STOP_LIMIT",
    mt5.ORDER_TYPE_SELL_STOP_LIMIT: "SELL_STOP_LIMIT",
}


def _trade_mode_label(mode: Any) -> str:
    try:
        m = int(mode)
    except (TypeError, ValueError):
        return "demo"
    if m == getattr(mt5, "ACCOUNT_TRADE_MODE_REAL", 2):
        return "real"
    if m == getattr(mt5, "ACCOUNT_TRADE_MODE_CONTEST", 1):
        return "contest"
    return "demo"


def _retcode_message(retcode: int | None, comment: str | None = None) -> str:
    code = int(retcode) if retcode is not None else -1
    label = _MT5_RETCODE_LABELS.get(code, f"MT5 error code {code}")
    clean_comment = (comment or "").strip()
    if clean_comment and clean_comment.lower() not in label.lower():
        return f"{label} ({code}): {clean_comment}"
    return f"{label} ({code})"


def _normalize_comment(raw: str | None, default: str = "TradeView") -> str:
    text = (raw or default).encode("ascii", errors="ignore").decode("ascii").strip()
    if not text:
        text = default
    return text[:31]


def _decimal_places(step: float) -> int:
    if not step or step <= 0:
        return 0
    s = f"{step:.10f}".rstrip("0")
    if "." not in s:
        return 0
    return len(s.split(".")[1])


def _round_price(price: float, digits: int, tick_size: float = 0.0) -> float:
    if not math.isfinite(price) or price <= 0:
        return 0.0
    if tick_size and tick_size > 0:
        steps = round(price / tick_size)
        p = steps * tick_size
    else:
        p = price
    return round(p, max(0, min(10, int(digits))))


def _round_volume(vol: float, vol_step: float, vol_min: float, vol_max: float) -> float:
    if not math.isfinite(vol) or vol <= 0:
        return 0.0
    step = vol_step if vol_step and vol_step > 0 else 0.01
    dec = min(_decimal_places(step), 8)
    units = math.floor(vol / step + 1e-9)
    rounded = round(units * step, dec)
    if vol_min > 0 and rounded < vol_min - 1e-12:
        return 0.0
    if vol_max > 0 and rounded > vol_max:
        rounded = round(math.floor(vol_max / step + 1e-9) * step, dec)
    return rounded


def _canonical_for_mt5_symbol(mt5_sym: str) -> str:
    up = (mt5_sym or "").upper()
    with _cache_lock:
        aliases: dict[str, str] = _catalog_cache.get("aliases", {})
    for canon, mapped in aliases.items():
        if mapped.upper() == up and canon.upper() in CANONICAL_ALIASES:
            return canon.upper()
    for suf in (".CASH", ".C", ".A", ".PRO", ".RAW", ".I"):
        if up.endswith(suf) and len(up) > len(suf):
            return up[: -len(suf)]
    return up


def _check_trade_ready_locked() -> tuple[Any, Any]:
    ti = mt5.terminal_info()
    if ti is None or not getattr(ti, "connected", False):
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected to trade server.")
    if not getattr(ti, "trade_allowed", False):
        raise HTTPException(
            status_code=403,
            detail="MT5 AutoTrading (Algo Trading) is disabled in terminal. Enable Algo Trading in MT5.",
        )
    ai = mt5.account_info()
    if ai is None:
        raise HTTPException(status_code=503, detail="Unable to read MT5 account info.")
    if not getattr(ai, "trade_allowed", False):
        raise HTTPException(
            status_code=403,
            detail="Trading is disabled on this MT5 account (check master password login).",
        )
    if not getattr(ai, "trade_expert", False):
        raise HTTPException(
            status_code=403,
            detail="Automated/API trading (trade_expert) is disabled by broker for this MT5 account.",
        )
    return (ti, ai)


def _get_supported_filling_modes(sym_info: Any) -> list[int]:
    # symbol_info.filling_mode is a bitmask: 1=SYMBOL_FILLING_FOK, 2=SYMBOL_FILLING_IOC
    mask = int(getattr(sym_info, "filling_mode", 0) or 0)
    candidates: list[int] = []
    if mask & 1:
        candidates.append(mt5.ORDER_FILLING_FOK)
    if mask & 2:
        candidates.append(mt5.ORDER_FILLING_IOC)
    for fb in (mt5.ORDER_FILLING_RETURN, mt5.ORDER_FILLING_IOC, mt5.ORDER_FILLING_FOK):
        if fb not in candidates:
            candidates.append(fb)
    return candidates


def _send_order_with_filling_fallback_locked(req: dict[str, Any], sym_info: Any) -> Any:
    modes = _get_supported_filling_modes(sym_info)
    last_res = None
    for mode in modes:
        attempt = dict(req)
        attempt["type_filling"] = mode
        check = mt5.order_check(attempt)
        if check is not None and check.retcode not in (0, mt5.TRADE_RETCODE_DONE):
            if check.retcode == 10030:
                last_res = check
                continue
        res = mt5.order_send(attempt)
        if res is None:
            err_code, err_msg = mt5.last_error()
            raise HTTPException(
                status_code=500,
                detail=f"MT5 order_send failed: {err_msg} ({err_code})",
            )
        if res.retcode in (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_PLACED, mt5.TRADE_RETCODE_DONE_PARTIAL):
            return res
        last_res = res
        if res.retcode != 10030:
            break
    if last_res is None:
        raise HTTPException(status_code=500, detail="MT5 order_send returned no response.")
    raise HTTPException(
        status_code=400,
        detail=_retcode_message(getattr(last_res, "retcode", None), getattr(last_res, "comment", None)),
    )


def _broker_sec_to_utc_ms(broker_sec: Any, utc_offset: int) -> int:
    try:
        sec = int(broker_sec or 0)
    except (TypeError, ValueError):
        return 0
    if sec <= 0:
        return 0
    return (sec - utc_offset) * 1000


class Mt5PlaceOrderBody(BaseModel):
    symbol: str
    side: Literal["buy", "sell"]
    type: Literal["market", "limit"]
    volume: float
    price: float | None = None
    sl: float | None = None
    tp: float | None = None
    deviation: int = 20
    magic: int = MAGIC_MANUAL
    comment: str | None = None


class Mt5ModifyOrderBody(BaseModel):
    ticket: int
    price: float
    sl: float | None = None
    tp: float | None = None


class Mt5CancelOrderBody(BaseModel):
    ticket: int


class Mt5PositionTpSlBody(BaseModel):
    ticket: int
    kind: Literal["tp", "sl"] | None = None
    price: float | None = None
    sl: float | None = None
    tp: float | None = None


class Mt5ClosePositionBody(BaseModel):
    ticket: int | None = None
    symbol: str | None = None
    side: Literal["buy", "sell"] | None = None
    volume: float | None = None
    deviation: int = 20
    magic: int = MAGIC_MANUAL
    comment: str | None = None


@app.get("/health")
def health() -> dict[str, Any]:
    return _health_snapshot()


@app.get("/symbol-info")
def get_symbol_info(symbol: str = Query(...)) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        mt5_sym = resolve_mt5_symbol_locked(symbol, allow_crypto_exact=True)
        if not mt5_sym:
            raise HTTPException(status_code=404, detail=f"Symbol not found in MT5: {symbol}")
        if not _select_symbol_locked(mt5_sym):
            raise HTTPException(status_code=404, detail=f"Unable to select MT5 symbol: {mt5_sym}")
        info = mt5.symbol_info(mt5_sym)
        if info is None:
            raise HTTPException(status_code=404, detail=f"Unable to read MT5 symbol info: {mt5_sym}")
        tick = mt5.symbol_info_tick(mt5_sym)
        bid = float(getattr(tick, "bid", 0.0) or 0.0) if tick else 0.0
        ask = float(getattr(tick, "ask", 0.0) or 0.0) if tick else 0.0
        ref_price = ask if ask > 0 else bid
        margin_per_lot = 0.0
        if ref_price > 0:
            try:
                m = mt5.order_calc_margin(mt5.ORDER_TYPE_BUY, mt5_sym, 1.0, ref_price)
                if m is not None and math.isfinite(float(m)):
                    margin_per_lot = float(m)
            except Exception:
                margin_per_lot = 0.0
        digits = int(getattr(info, "digits", 2) or 2)
        point = float(getattr(info, "point", 0.0) or (10 ** -digits))
        tick_size = float(getattr(info, "trade_tick_size", 0.0) or point)
        tick_value = float(getattr(info, "trade_tick_value", 0.0) or 0.0)
        tick_value_profit = float(getattr(info, "trade_tick_value_profit", 0.0) or tick_value)
        tick_value_loss = float(getattr(info, "trade_tick_value_loss", 0.0) or tick_value)
        return {
            "symbol": symbol.upper(),
            "mt5Symbol": mt5_sym,
            "digits": digits,
            "point": point,
            "tickSize": tick_size,
            "tickValue": tick_value,
            "tickValueProfit": tick_value_profit,
            "tickValueLoss": tick_value_loss,
            "contractSize": float(getattr(info, "trade_contract_size", 1.0) or 1.0),
            "volumeMin": float(getattr(info, "volume_min", 0.01) or 0.01),
            "volumeMax": float(getattr(info, "volume_max", 100.0) or 100.0),
            "volumeStep": float(getattr(info, "volume_step", 0.01) or 0.01),
            "stopsLevel": int(getattr(info, "trade_stops_level", 0) or 0),
            "fillingMode": int(getattr(info, "filling_mode", 0) or 0),
            "tradeMode": int(getattr(info, "trade_mode", 0) or 0),
            "bid": bid,
            "ask": ask,
            "spread": int(getattr(info, "spread", 0) or 0),
            "currencyProfit": getattr(info, "currency_profit", "") or "",
            "currencyMargin": getattr(info, "currency_margin", "") or "",
            "marginPerLot": margin_per_lot,
        }


@app.get("/account")
def get_account(
    includeHistory: bool = Query(default=False),
    days: int = Query(default=7, ge=1, le=90),
) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        ti = mt5.terminal_info()
        ai = mt5.account_info()
        if ai is None:
            raise HTTPException(status_code=503, detail="Unable to read MT5 account info.")
        utc_offset = get_broker_utc_offset_locked()
        raw_pos = mt5.positions_get() or []
        raw_ord = mt5.orders_get() or []

        positions_out: list[dict[str, Any]] = []
        for p in raw_pos:
            sym = getattr(p, "symbol", "") or ""
            pos_type = int(getattr(p, "type", 0))
            side = "buy" if pos_type == mt5.POSITION_TYPE_BUY else "sell"
            positions_out.append({
                "ticket": int(getattr(p, "ticket", 0)),
                "symbol": sym,
                "canonicalSymbol": _canonical_for_mt5_symbol(sym),
                "side": side,
                "volume": float(getattr(p, "volume", 0.0) or 0.0),
                "entryPrice": float(getattr(p, "price_open", 0.0) or 0.0),
                "currentPrice": float(getattr(p, "price_current", 0.0) or 0.0),
                "sl": float(getattr(p, "sl", 0.0) or 0.0),
                "tp": float(getattr(p, "tp", 0.0) or 0.0),
                "profit": float(getattr(p, "profit", 0.0) or 0.0),
                "swap": float(getattr(p, "swap", 0.0) or 0.0),
                "commission": float(getattr(p, "commission", 0.0) or 0.0),
                "magic": int(getattr(p, "magic", 0) or 0),
                "comment": getattr(p, "comment", "") or "",
                "timeMs": _broker_sec_to_utc_ms(getattr(p, "time", 0), utc_offset),
            })

        orders_out: list[dict[str, Any]] = []
        for o in raw_ord:
            sym = getattr(o, "symbol", "") or ""
            ord_type = int(getattr(o, "type", 0))
            type_label = _ORDER_TYPE_LABELS.get(ord_type, str(ord_type))
            side = "buy" if ord_type in (
                mt5.ORDER_TYPE_BUY,
                mt5.ORDER_TYPE_BUY_LIMIT,
                mt5.ORDER_TYPE_BUY_STOP,
                mt5.ORDER_TYPE_BUY_STOP_LIMIT,
            ) else "sell"
            orders_out.append({
                "ticket": int(getattr(o, "ticket", 0)),
                "symbol": sym,
                "canonicalSymbol": _canonical_for_mt5_symbol(sym),
                "side": side,
                "type": type_label,
                "volume": float(getattr(o, "volume_current", getattr(o, "volume_initial", 0.0)) or 0.0),
                "price": float(getattr(o, "price_open", 0.0) or 0.0),
                "sl": float(getattr(o, "sl", 0.0) or 0.0),
                "tp": float(getattr(o, "tp", 0.0) or 0.0),
                "magic": int(getattr(o, "magic", 0) or 0),
                "comment": getattr(o, "comment", "") or "",
                "timeMs": _broker_sec_to_utc_ms(getattr(o, "time_setup", 0), utc_offset),
            })

        deals_out: list[dict[str, Any]] = []
        if includeHistory:
            dt_to = datetime.now(tz=timezone.utc) + timedelta(days=1)
            dt_from = datetime.now(tz=timezone.utc) - timedelta(days=days)
            raw_deals = mt5.history_deals_get(dt_from, dt_to) or []
            out_entries = {
                getattr(mt5, "DEAL_ENTRY_OUT", 1),
                getattr(mt5, "DEAL_ENTRY_INOUT", 2),
                getattr(mt5, "DEAL_ENTRY_OUT_BY", 3),
            }
            for d in reversed(raw_deals):
                entry = int(getattr(d, "entry", -1))
                deal_type = int(getattr(d, "type", -1))
                if entry not in out_entries:
                    continue
                if deal_type not in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL):
                    continue
                sym = getattr(d, "symbol", "") or ""
                # For closing deals, deal_type BUY closes a SHORT; show original position side or deal side clearly
                side = "buy" if deal_type == mt5.DEAL_TYPE_BUY else "sell"
                deals_out.append({
                    "ticket": int(getattr(d, "ticket", 0)),
                    "positionId": int(getattr(d, "position_id", 0)),
                    "symbol": sym,
                    "canonicalSymbol": _canonical_for_mt5_symbol(sym),
                    "side": side,
                    "volume": float(getattr(d, "volume", 0.0) or 0.0),
                    "price": float(getattr(d, "price", 0.0) or 0.0),
                    "profit": float(getattr(d, "profit", 0.0) or 0.0),
                    "swap": float(getattr(d, "swap", 0.0) or 0.0),
                    "commission": float(getattr(d, "commission", 0.0) or 0.0),
                    "comment": getattr(d, "comment", "") or "",
                    "timeMs": _broker_sec_to_utc_ms(getattr(d, "time", 0), utc_offset),
                })
                if len(deals_out) >= 100:
                    break

        trade_allowed = bool(
            ti
            and getattr(ti, "connected", False)
            and getattr(ti, "trade_allowed", False)
            and getattr(ai, "trade_allowed", False)
            and getattr(ai, "trade_expert", False)
        )

        return {
            "connected": bool(ti and getattr(ti, "connected", False)),
            "login": int(getattr(ai, "login", 0)),
            "server": getattr(ai, "server", "") or "",
            "company": getattr(ti, "company", "") or "" if ti else "",
            "currency": getattr(ai, "currency", "USD") or "USD",
            "tradeMode": _trade_mode_label(getattr(ai, "trade_mode", 0)),
            "tradeAllowed": trade_allowed,
            "balance": float(getattr(ai, "balance", 0.0) or 0.0),
            "equity": float(getattr(ai, "equity", 0.0) or 0.0),
            "margin": float(getattr(ai, "margin", 0.0) or 0.0),
            "freeMargin": float(getattr(ai, "margin_free", 0.0) or 0.0),
            "marginLevel": float(getattr(ai, "margin_level", 0.0) or 0.0),
            "profit": float(getattr(ai, "profit", 0.0) or 0.0),
            "leverage": int(getattr(ai, "leverage", 0) or 0),
            "positions": positions_out,
            "openOrders": orders_out,
            "deals": deals_out,
            "updatedAt": int(time.time() * 1000),
        }


def _validate_sl_tp_locked(
    side: str,
    ref_price: float,
    sl: float | None,
    tp: float | None,
    digits: int,
    tick_size: float,
    stops_dist: float,
) -> tuple[float, float]:
    out_sl = 0.0
    out_tp = 0.0
    eps = max(tick_size * 0.5, 1e-10)
    if sl is not None and sl > 0:
        out_sl = _round_price(sl, digits, tick_size)
        if side == "buy":
            if out_sl >= ref_price - eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"BUY SL ({out_sl}) must be below price ({ref_price}).",
                )
            if stops_dist > 0 and (ref_price - out_sl) < stops_dist - eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"BUY SL is too close to price (min stops distance {stops_dist}).",
                )
        else:
            if out_sl <= ref_price + eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"SELL SL ({out_sl}) must be above price ({ref_price}).",
                )
            if stops_dist > 0 and (out_sl - ref_price) < stops_dist - eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"SELL SL is too close to price (min stops distance {stops_dist}).",
                )
    if tp is not None and tp > 0:
        out_tp = _round_price(tp, digits, tick_size)
        if side == "buy":
            if out_tp <= ref_price + eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"BUY TP ({out_tp}) must be above price ({ref_price}).",
                )
            if stops_dist > 0 and (out_tp - ref_price) < stops_dist - eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"BUY TP is too close to price (min stops distance {stops_dist}).",
                )
        else:
            if out_tp >= ref_price - eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"SELL TP ({out_tp}) must be below price ({ref_price}).",
                )
            if stops_dist > 0 and (ref_price - out_tp) < stops_dist - eps:
                raise HTTPException(
                    status_code=400,
                    detail=f"SELL TP is too close to price (min stops distance {stops_dist}).",
                )
    return (out_sl, out_tp)


@app.post("/order")
def place_order(body: Mt5PlaceOrderBody) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        _check_trade_ready_locked()
        mt5_sym = resolve_mt5_symbol_locked(body.symbol, allow_crypto_exact=True)
        if not mt5_sym:
            raise HTTPException(status_code=404, detail=f"Symbol not found in MT5: {body.symbol}")
        if not _select_symbol_locked(mt5_sym):
            raise HTTPException(status_code=404, detail=f"Unable to select MT5 symbol: {mt5_sym}")
        sym_info = mt5.symbol_info(mt5_sym)
        if sym_info is None:
            raise HTTPException(status_code=404, detail=f"Unable to read MT5 symbol info: {mt5_sym}")
        tick = mt5.symbol_info_tick(mt5_sym)
        if tick is None or (float(tick.bid or 0) <= 0 and float(tick.ask or 0) <= 0):
            raise HTTPException(status_code=400, detail=f"No live quotes available for {mt5_sym}.")

        digits = int(getattr(sym_info, "digits", 2) or 2)
        point = float(getattr(sym_info, "point", 0.0) or (10 ** -digits))
        tick_size = float(getattr(sym_info, "trade_tick_size", 0.0) or point)
        stops_dist = int(getattr(sym_info, "trade_stops_level", 0) or 0) * point
        vol_min = float(getattr(sym_info, "volume_min", 0.01) or 0.01)
        vol_max = float(getattr(sym_info, "volume_max", 100.0) or 100.0)
        vol_step = float(getattr(sym_info, "volume_step", 0.01) or 0.01)

        volume = _round_volume(body.volume, vol_step, vol_min, vol_max)
        if volume <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid lot size {body.volume} for {mt5_sym} (min {vol_min}, max {vol_max}, step {vol_step}).",
            )

        bid = float(tick.bid or tick.ask)
        ask = float(tick.ask or tick.bid)
        comment = _normalize_comment(body.comment, "TradeView")
        magic = int(body.magic or MAGIC_MANUAL)

        if body.type == "market":
            exec_price = ask if body.side == "buy" else bid
            mt5_type = mt5.ORDER_TYPE_BUY if body.side == "buy" else mt5.ORDER_TYPE_SELL
            out_sl, out_tp = _validate_sl_tp_locked(
                body.side, exec_price, body.sl, body.tp, digits, tick_size, stops_dist
            )
            req: dict[str, Any] = {
                "action": mt5.TRADE_ACTION_DEAL,
                "symbol": mt5_sym,
                "volume": volume,
                "type": mt5_type,
                "price": exec_price,
                "deviation": max(1, int(body.deviation or 20)),
                "magic": magic,
                "comment": comment,
                "type_time": mt5.ORDER_TIME_GTC,
            }
            if out_sl > 0:
                req["sl"] = out_sl
            if out_tp > 0:
                req["tp"] = out_tp
        else:
            if body.price is None or not math.isfinite(body.price) or body.price <= 0:
                raise HTTPException(status_code=400, detail="Valid limit price is required.")
            limit_price = _round_price(body.price, digits, tick_size)
            # STRICT LIMIT DIRECTION CHECK (do NOT convert to Stop orders)
            if body.side == "buy":
                if limit_price >= ask:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Buy Limit price ({limit_price}) must be strictly below current Ask price ({ask}).",
                    )
                if stops_dist > 0 and (ask - limit_price) < stops_dist:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Buy Limit is too close to Ask ({ask}); min distance is {stops_dist}.",
                    )
                mt5_type = mt5.ORDER_TYPE_BUY_LIMIT
            else:
                if limit_price <= bid:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Sell Limit price ({limit_price}) must be strictly above current Bid price ({bid}).",
                    )
                if stops_dist > 0 and (limit_price - bid) < stops_dist:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Sell Limit is too close to Bid ({bid}); min distance is {stops_dist}.",
                    )
                mt5_type = mt5.ORDER_TYPE_SELL_LIMIT

            exec_price = limit_price
            out_sl, out_tp = _validate_sl_tp_locked(
                body.side, exec_price, body.sl, body.tp, digits, tick_size, stops_dist
            )
            req = {
                "action": mt5.TRADE_ACTION_PENDING,
                "symbol": mt5_sym,
                "volume": volume,
                "type": mt5_type,
                "price": exec_price,
                "magic": magic,
                "comment": comment,
                "type_time": mt5.ORDER_TIME_GTC,
            }
            if out_sl > 0:
                req["sl"] = out_sl
            if out_tp > 0:
                req["tp"] = out_tp

        res = _send_order_with_filling_fallback_locked(req, sym_info)
        filled_price = float(getattr(res, "price", 0.0) or exec_price)
        order_ticket = int(getattr(res, "order", 0) or 0)
        deal_ticket = int(getattr(res, "deal", 0) or 0)
        return {
            "ok": True,
            "ticket": order_ticket or deal_ticket,
            "order": order_ticket,
            "deal": deal_ticket,
            "symbol": body.symbol.upper(),
            "mt5Symbol": mt5_sym,
            "side": body.side,
            "type": body.type,
            "volume": float(getattr(res, "volume", volume) or volume),
            "price": filled_price if filled_price > 0 else exec_price,
            "sl": out_sl,
            "tp": out_tp,
            "retcode": int(getattr(res, "retcode", 0) or 0),
            "comment": getattr(res, "comment", "") or "",
        }


@app.put("/order")
def modify_order(body: Mt5ModifyOrderBody) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        _check_trade_ready_locked()
        existing_list = mt5.orders_get(ticket=int(body.ticket))
        if not existing_list:
            raise HTTPException(status_code=404, detail=f"MT5 pending order not found: {body.ticket}")
        existing = existing_list[0]
        mt5_sym = existing.symbol
        sym_info = mt5.symbol_info(mt5_sym)
        if sym_info is None:
            raise HTTPException(status_code=404, detail=f"Unable to read MT5 symbol info: {mt5_sym}")
        tick = mt5.symbol_info_tick(mt5_sym)
        if tick is None:
            raise HTTPException(status_code=400, detail=f"No live quotes available for {mt5_sym}.")

        digits = int(getattr(sym_info, "digits", 2) or 2)
        point = float(getattr(sym_info, "point", 0.0) or (10 ** -digits))
        tick_size = float(getattr(sym_info, "trade_tick_size", 0.0) or point)
        stops_dist = int(getattr(sym_info, "trade_stops_level", 0) or 0) * point
        bid = float(tick.bid or tick.ask)
        ask = float(tick.ask or tick.bid)

        new_price = _round_price(body.price, digits, tick_size)
        if new_price <= 0:
            raise HTTPException(status_code=400, detail="Invalid pending order price.")

        ord_type = int(getattr(existing, "type", 0))
        if ord_type == mt5.ORDER_TYPE_BUY_LIMIT and new_price >= ask:
            raise HTTPException(
                status_code=400,
                detail=f"Buy Limit price ({new_price}) must be strictly below current Ask price ({ask}).",
            )
        if ord_type == mt5.ORDER_TYPE_SELL_LIMIT and new_price <= bid:
            raise HTTPException(
                status_code=400,
                detail=f"Sell Limit price ({new_price}) must be strictly above current Bid price ({bid}).",
            )

        new_sl = float(getattr(existing, "sl", 0.0) or 0.0) if body.sl is None else (
            0.0 if body.sl <= 0 else _round_price(body.sl, digits, tick_size)
        )
        new_tp = float(getattr(existing, "tp", 0.0) or 0.0) if body.tp is None else (
            0.0 if body.tp <= 0 else _round_price(body.tp, digits, tick_size)
        )

        side = "buy" if ord_type in (
            mt5.ORDER_TYPE_BUY_LIMIT,
            mt5.ORDER_TYPE_BUY_STOP,
            mt5.ORDER_TYPE_BUY_STOP_LIMIT,
        ) else "sell"
        if new_sl > 0 or new_tp > 0:
            _validate_sl_tp_locked(
                side,
                new_price,
                new_sl if new_sl > 0 else None,
                new_tp if new_tp > 0 else None,
                digits,
                tick_size,
                stops_dist,
            )

        req = {
            "action": mt5.TRADE_ACTION_MODIFY,
            "order": int(body.ticket),
            "symbol": mt5_sym,
            "price": new_price,
            "sl": new_sl,
            "tp": new_tp,
            "type_time": int(getattr(existing, "type_time", mt5.ORDER_TIME_GTC) or mt5.ORDER_TIME_GTC),
        }
        res = mt5.order_send(req)
        if res is None:
            err_code, err_msg = mt5.last_error()
            raise HTTPException(status_code=500, detail=f"MT5 modify failed: {err_msg} ({err_code})")
        if res.retcode not in (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_PLACED, 10025):
            raise HTTPException(status_code=400, detail=_retcode_message(res.retcode, res.comment))
        return {
            "ok": True,
            "ticket": int(body.ticket),
            "symbol": mt5_sym,
            "price": new_price,
            "sl": new_sl,
            "tp": new_tp,
            "retcode": int(res.retcode),
        }


@app.delete("/order")
def cancel_order(
    ticket: int | None = Query(default=None),
    body: Mt5CancelOrderBody | None = Body(default=None),
) -> dict[str, Any]:
    target_ticket = body.ticket if body is not None else ticket
    if not target_ticket or int(target_ticket) <= 0:
        raise HTTPException(status_code=400, detail="Order ticket is required.")
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        _check_trade_ready_locked()
        existing_list = mt5.orders_get(ticket=int(target_ticket))
        if not existing_list:
            raise HTTPException(status_code=404, detail=f"MT5 pending order not found: {target_ticket}")
        req = {
            "action": mt5.TRADE_ACTION_REMOVE,
            "order": int(target_ticket),
        }
        res = mt5.order_send(req)
        if res is None:
            err_code, err_msg = mt5.last_error()
            raise HTTPException(status_code=500, detail=f"MT5 cancel failed: {err_msg} ({err_code})")
        if res.retcode not in (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_PLACED):
            raise HTTPException(status_code=400, detail=_retcode_message(res.retcode, res.comment))
        return {"ok": True, "ticket": int(target_ticket), "retcode": int(res.retcode)}


@app.post("/position/tpsl")
def set_position_tpsl(body: Mt5PositionTpSlBody) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        _check_trade_ready_locked()
        pos_list = mt5.positions_get(ticket=int(body.ticket))
        if not pos_list:
            raise HTTPException(status_code=404, detail=f"MT5 position not found: {body.ticket}")
        pos = pos_list[0]
        mt5_sym = pos.symbol
        sym_info = mt5.symbol_info(mt5_sym)
        if sym_info is None:
            raise HTTPException(status_code=404, detail=f"Unable to read MT5 symbol info: {mt5_sym}")
        tick = mt5.symbol_info_tick(mt5_sym)
        digits = int(getattr(sym_info, "digits", 2) or 2)
        point = float(getattr(sym_info, "point", 0.0) or (10 ** -digits))
        tick_size = float(getattr(sym_info, "trade_tick_size", 0.0) or point)
        stops_dist = int(getattr(sym_info, "trade_stops_level", 0) or 0) * point

        # IMPORTANT: TRADE_ACTION_SLTP overwrites BOTH sl & tp; always preserve the unchanged side.
        new_sl = float(getattr(pos, "sl", 0.0) or 0.0)
        new_tp = float(getattr(pos, "tp", 0.0) or 0.0)

        if body.kind == "tp":
            new_tp = 0.0 if (body.price is None or body.price <= 0) else _round_price(body.price, digits, tick_size)
        elif body.kind == "sl":
            new_sl = 0.0 if (body.price is None or body.price <= 0) else _round_price(body.price, digits, tick_size)
        else:
            if body.sl is not None:
                new_sl = 0.0 if body.sl <= 0 else _round_price(body.sl, digits, tick_size)
            if body.tp is not None:
                new_tp = 0.0 if body.tp <= 0 else _round_price(body.tp, digits, tick_size)

        pos_side = "buy" if int(getattr(pos, "type", 0)) == mt5.POSITION_TYPE_BUY else "sell"
        current_price = (
            float(tick.bid if pos_side == "buy" else tick.ask)
            if tick and (tick.bid or tick.ask)
            else float(getattr(pos, "price_current", getattr(pos, "price_open", 0.0)))
        )
        if current_price > 0:
            check_sl = new_sl if (body.kind == "sl" or (body.kind is None and body.sl is not None and body.sl > 0)) else None
            check_tp = new_tp if (body.kind == "tp" or (body.kind is None and body.tp is not None and body.tp > 0)) else None
            if (check_sl and check_sl > 0) or (check_tp and check_tp > 0):
                _validate_sl_tp_locked(
                    pos_side,
                    current_price,
                    check_sl if (check_sl and check_sl > 0) else None,
                    check_tp if (check_tp and check_tp > 0) else None,
                    digits,
                    tick_size,
                    stops_dist,
                )

        req = {
            "action": mt5.TRADE_ACTION_SLTP,
            "position": int(body.ticket),
            "symbol": mt5_sym,
            "sl": new_sl,
            "tp": new_tp,
        }
        res = mt5.order_send(req)
        if res is None:
            err_code, err_msg = mt5.last_error()
            raise HTTPException(status_code=500, detail=f"MT5 SL/TP update failed: {err_msg} ({err_code})")
        if res.retcode not in (mt5.TRADE_RETCODE_DONE, 10025):
            raise HTTPException(status_code=400, detail=_retcode_message(res.retcode, res.comment))
        return {
            "ok": True,
            "ticket": int(body.ticket),
            "symbol": mt5_sym,
            "sl": new_sl,
            "tp": new_tp,
            "retcode": int(res.retcode),
        }


@app.post("/position/close")
def close_position(body: Mt5ClosePositionBody) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    with mt5_lock:
        _check_trade_ready_locked()
        targets: list[Any] = []
        if body.ticket is not None and int(body.ticket) > 0:
            found = mt5.positions_get(ticket=int(body.ticket))
            if not found:
                raise HTTPException(status_code=404, detail=f"MT5 position not found: {body.ticket}")
            targets = list(found)
        elif body.symbol:
            mt5_sym = resolve_mt5_symbol_locked(body.symbol, allow_crypto_exact=True)
            if not mt5_sym:
                raise HTTPException(status_code=404, detail=f"Symbol not found in MT5: {body.symbol}")
            all_pos = mt5.positions_get(symbol=mt5_sym) or []
            for p in all_pos:
                p_side = "buy" if int(getattr(p, "type", 0)) == mt5.POSITION_TYPE_BUY else "sell"
                if body.side and p_side != body.side:
                    continue
                targets.append(p)
        else:
            raise HTTPException(status_code=400, detail="Either ticket or symbol is required.")

        if not targets:
            return {"ok": True, "closedCount": 0, "closedVolume": 0.0, "tickets": [], "price": 0.0}

        comment = _normalize_comment(body.comment, "TV-Close")
        magic = int(body.magic or MAGIC_MANUAL)
        closed_tickets: list[int] = []
        closed_volume = 0.0
        last_price = 0.0

        for pos in targets:
            mt5_sym = pos.symbol
            if not _select_symbol_locked(mt5_sym):
                raise HTTPException(status_code=404, detail=f"Unable to select MT5 symbol: {mt5_sym}")
            sym_info = mt5.symbol_info(mt5_sym)
            tick = mt5.symbol_info_tick(mt5_sym)
            if sym_info is None or tick is None:
                raise HTTPException(status_code=400, detail=f"No quotes available to close {mt5_sym}.")
            is_buy = int(getattr(pos, "type", 0)) == mt5.POSITION_TYPE_BUY
            opp_type = mt5.ORDER_TYPE_SELL if is_buy else mt5.ORDER_TYPE_BUY
            close_price = float(tick.bid if is_buy else tick.ask)
            pos_vol = float(getattr(pos, "volume", 0.0) or 0.0)
            vol_step = float(getattr(sym_info, "volume_step", 0.01) or 0.01)
            vol_min = float(getattr(sym_info, "volume_min", 0.01) or 0.01)
            vol_max = float(getattr(sym_info, "volume_max", 100.0) or 100.0)
            req_vol = pos_vol
            if body.volume is not None and body.volume > 0 and len(targets) == 1:
                req_vol = min(pos_vol, _round_volume(body.volume, vol_step, vol_min, vol_max))
            if req_vol <= 0:
                raise HTTPException(status_code=400, detail=f"Invalid close volume for ticket {pos.ticket}.")
            req = {
                "action": mt5.TRADE_ACTION_DEAL,
                "position": int(pos.ticket),
                "symbol": mt5_sym,
                "volume": req_vol,
                "type": opp_type,
                "price": close_price,
                "deviation": max(1, int(body.deviation or 20)),
                "magic": magic,
                "comment": comment,
                "type_time": mt5.ORDER_TIME_GTC,
            }
            res = _send_order_with_filling_fallback_locked(req, sym_info)
            closed_tickets.append(int(pos.ticket))
            closed_volume += float(getattr(res, "volume", req_vol) or req_vol)
            last_price = float(getattr(res, "price", close_price) or close_price)

        return {
            "ok": True,
            "closedCount": len(closed_tickets),
            "closedVolume": round(closed_volume, 8),
            "tickets": closed_tickets,
            "price": last_price,
        }


@app.get("/symbols")
def get_symbols(refresh: bool = Query(default=False)) -> dict[str, Any]:
    ok = ensure_mt5(force_catalog=refresh)
    if not ok:
        return {
            "connected": False,
            "server": None,
            "company": None,
            "utcOffsetSec": 0,
            "symbols": [],
            "aliases": {},
        }
    with mt5_lock:
        offset = get_broker_utc_offset_locked()
    with _cache_lock:
        return {
            "connected": True,
            "server": _catalog_cache["server"],
            "company": _catalog_cache["company"],
            "utcOffsetSec": offset,
            "symbols": _catalog_cache["symbols"],
            "aliases": _catalog_cache["aliases"],
        }


@app.get("/klines")
def get_klines(
    symbol: str = Query(...),
    interval: str = Query(default="1h"),
    limit: int = Query(default=500, ge=1, le=5000),
    endTime: int | None = Query(default=None),
) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")
    if interval not in INTERVAL_MAP:
        raise HTTPException(status_code=400, detail=f"Unsupported interval: {interval}")

    tf, agg_sec = INTERVAL_MAP[interval]
    fetch_count = min(15000, limit * 3 + 6) if agg_sec > 0 else limit

    with mt5_lock:
        mt5_sym = resolve_mt5_symbol_locked(symbol, allow_crypto_exact=True)
        if not mt5_sym:
            raise HTTPException(status_code=404, detail=f"Symbol not found in MT5: {symbol}")
        if not _select_symbol_locked(mt5_sym):
            raise HTTPException(status_code=404, detail=f"Unable to select MT5 symbol: {mt5_sym}")
        utc_offset = get_broker_utc_offset_locked()
        candle_offset = _effective_candle_utc_offset(tf, utc_offset)

        if endTime is None:
            rates = mt5.copy_rates_from_pos(mt5_sym, tf, 0, fetch_count)
        else:
            broker_sec = int(endTime / 1000) + candle_offset
            dt_end = datetime.fromtimestamp(broker_sec, tz=timezone.utc)
            rates = mt5.copy_rates_from(mt5_sym, tf, dt_end, fetch_count + 4)

    max_time = None if tf in CALENDAR_TIMEFRAMES else int(time.time()) + 120
    candles = _rates_to_candles(rates, candle_offset, agg_sec, max_time=max_time)
    if endTime is not None:
        candles = [c for c in candles if c["time"] * 1000 < endTime]
    if len(candles) > limit:
        candles = candles[-limit:]

    return {
        "symbol": symbol.upper(),
        "mt5Symbol": mt5_sym,
        "interval": interval,
        "utcOffsetSec": utc_offset,
        "candles": candles,
    }


@app.get("/tickers")
def get_tickers(symbols: str = Query(default="")) -> dict[str, Any]:
    if not ensure_mt5():
        raise HTTPException(status_code=503, detail="MT5 terminal is not connected")

    raw_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    unique_list = list(dict.fromkeys(raw_list))
    tickers: list[dict[str, Any]] = []

    with mt5_lock:
        for canon in unique_list:
            mt5_sym = resolve_mt5_symbol_locked(canon, allow_crypto_exact=False)
            if not mt5_sym:
                continue
            if not _select_symbol_locked(mt5_sym):
                continue
            t = _build_ticker_locked(canon, mt5_sym)
            if t is not None:
                tickers.append(t)

    return {"tickers": tickers}


def _read_live_kline_sync(mt5_sym: str, tf: int, agg_sec: int) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    with mt5_lock:
        if mt5.terminal_info() is None:
            if not _initialize_mt5_locked():
                return (None, None)
        utc_offset = get_broker_utc_offset_locked()
        candle_offset = _effective_candle_utc_offset(tf, utc_offset)
        count = 6 if agg_sec > 0 else 2
        rates = mt5.copy_rates_from_pos(mt5_sym, tf, 0, count)
        max_time = None if tf in CALENDAR_TIMEFRAMES else int(time.time()) + 120
        candles = _rates_to_candles(rates, candle_offset, agg_sec, max_time=max_time)
        if not candles:
            return (None, None)
        cur = dict(candles[-1])
        prev = dict(candles[-2]) if len(candles) >= 2 else None
        # Keep close aligned with latest tick if bar is active
        tick = mt5.symbol_info_tick(mt5_sym)
        tick_p = _tick_price(tick)
        if tick_p is not None and tick_p > 0:
            cur["close"] = tick_p
            if tick_p > cur["high"]:
                cur["high"] = tick_p
            if tick_p < cur["low"]:
                cur["low"] = tick_p
        return (cur, prev)


@app.websocket("/ws/kline")
async def ws_kline(ws: WebSocket, symbol: str = Query(...), interval: str = Query(default="1h")) -> None:
    await ws.accept()
    if interval not in INTERVAL_MAP:
        await ws.close(code=1003, reason=f"Unsupported interval: {interval}")
        return
    ok = await asyncio.to_thread(ensure_mt5)
    if not ok:
        await ws.close(code=1013, reason="MT5 not connected")
        return

    tf, agg_sec = INTERVAL_MAP[interval]
    with mt5_lock:
        mt5_sym = resolve_mt5_symbol_locked(symbol, allow_crypto_exact=True)
        if not mt5_sym or not _select_symbol_locked(mt5_sym):
            mt5_sym = None

    if not mt5_sym:
        await ws.close(code=1008, reason=f"Symbol not found in MT5: {symbol}")
        return

    canon = symbol.upper()
    last_sent: dict[str, Any] | None = None

    try:
        while True:
            cur, prev = await asyncio.to_thread(_read_live_kline_sync, mt5_sym, tf, agg_sec)
            if cur is not None:
                if last_sent is not None and cur["time"] > last_sent["time"] and prev is not None:
                    await ws.send_json({
                        "type": "kline",
                        "symbol": canon,
                        "mt5Symbol": mt5_sym,
                        "candle": prev,
                        "isClosed": True,
                    })
                if last_sent is None or cur != last_sent:
                    last_sent = cur
                    await ws.send_json({
                        "type": "kline",
                        "symbol": canon,
                        "mt5Symbol": mt5_sym,
                        "candle": cur,
                        "isClosed": False,
                    })
            await asyncio.sleep(0.10)
    except WebSocketDisconnect:
        return
    except Exception:
        try:
            await ws.close(code=1011)
        except Exception:
            pass


def _resolve_and_select_batch_sync(symbols: list[str]) -> list[tuple[str, str]]:
    resolved: list[tuple[str, str]] = []
    with mt5_lock:
        for canon in symbols:
            mt5_sym = resolve_mt5_symbol_locked(canon, allow_crypto_exact=False)
            if not mt5_sym:
                continue
            if _select_symbol_locked(mt5_sym):
                resolved.append((canon, mt5_sym))
    return resolved


def _poll_tickers_sync(
    resolved: list[tuple[str, str]],
    d1_cache: dict[str, tuple[float, Any]],
) -> list[dict[str, Any]]:
    now = time.time()
    out: list[dict[str, Any]] = []
    with mt5_lock:
        if mt5.terminal_info() is None:
            if not _initialize_mt5_locked():
                return []
        for canon, mt5_sym in resolved:
            cached = d1_cache.get(mt5_sym)
            if cached is None or (now - cached[0] >= 15.0):
                rates = mt5.copy_rates_from_pos(mt5_sym, mt5.TIMEFRAME_D1, 0, 1)
                bar = rates[-1] if (rates is not None and len(rates) > 0) else None
                d1_cache[mt5_sym] = (now, bar)
            else:
                bar = cached[1]
            t = _build_ticker_locked(canon, mt5_sym, d1_bar=bar)
            if t is not None:
                out.append(t)
    return out


@app.websocket("/ws/tickers")
async def ws_tickers(ws: WebSocket, symbols: str = Query(default="")) -> None:
    await ws.accept()
    ok = await asyncio.to_thread(ensure_mt5)
    if not ok:
        await ws.close(code=1013, reason="MT5 not connected")
        return

    raw_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    unique_list = list(dict.fromkeys(raw_list))
    resolved = await asyncio.to_thread(_resolve_and_select_batch_sync, unique_list)
    if not resolved:
        await ws.close(code=1008, reason="No matching MT5 symbols")
        return

    d1_cache: dict[str, tuple[float, Any]] = {}
    last_state: dict[str, tuple[float, int]] = {}
    first = True

    try:
        while True:
            tickers = await asyncio.to_thread(_poll_tickers_sync, resolved, d1_cache)
            if first:
                first = False
                if tickers:
                    for t in tickers:
                        last_state[t["symbol"]] = (t["price"], t["volume"])
                    await ws.send_json({"type": "tickers", "updates": tickers})
            else:
                changed: list[dict[str, Any]] = []
                for t in tickers:
                    key = (t["price"], t["volume"])
                    if last_state.get(t["symbol"]) != key:
                        last_state[t["symbol"]] = key
                        changed.append(t)
                if changed:
                    await ws.send_json({"type": "tickers", "updates": changed})
            await asyncio.sleep(0.15)
    except WebSocketDisconnect:
        return
    except Exception:
        try:
            await ws.close(code=1011)
        except Exception:
            pass


if __name__ == "__main__":
    uvicorn.run(app, host=BRIDGE_HOST, port=BRIDGE_PORT, log_level="info")
