from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import threading
import time
from typing import Any

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import MetaTrader5 as mt5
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
        }
    with mt5_lock:
        offset = get_broker_utc_offset_locked()
    with _cache_lock:
        return {
            "connected": True,
            "server": _catalog_cache["server"],
            "company": _catalog_cache["company"],
            "terminalPath": _catalog_cache.get("terminalPath"),
            "utcOffsetSec": offset,
            "symbolCount": len(_catalog_cache["symbols"]),
        }


@app.get("/health")
def health() -> dict[str, Any]:
    return _health_snapshot()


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
