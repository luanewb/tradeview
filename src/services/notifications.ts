import type { AlertSourceKind, Interval, OrderSide, TelegramConfig } from '../types/trading';
import { formatAlertInterval } from '../utils/alerts';
import { formatPrice } from '../utils/indicators';
import { claimAlertTriggerOnServer } from './accountSync';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const notif = new Notification(title, {
      body,
      tag,
      silent: false,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface TelegramAlertPayload {
  title: string;
  symbol: string;
  interval?: Interval;
  sourceKind?: AlertSourceKind;
  indicatorTitle?: string;
  conditionSummary?: string;
  triggerPrice: number;
  message: string;
  triggeredAt: number;
  strategyAction?: 'buy' | 'sell';
  strategyEventKind?: 'entry_long' | 'entry_short' | 'close_long' | 'close_short';
  strategyExitReason?: 'tp' | 'sl' | 'be' | 'signal' | 'reverse';
  strategyEntryPrice?: number;
  strategyStopLoss?: number;
  strategyTakeProfit?: number;
  strategyPnl?: number;
}

export function formatTelegramAlertHtml(payload: TelegramAlertPayload): string {
  const tf = formatAlertInterval(payload.interval);
  const symbolLine = tf ? `${payload.symbol}, ${tf}` : payload.symbol;
  const ts = new Date(payload.triggeredAt).toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  if (payload.strategyEventKind) {
    const kind = payload.strategyEventKind;
    const isEntry = kind === 'entry_long' || kind === 'entry_short';
    const side = kind.endsWith('long') ? 'LONG' : 'SHORT';
    const sourceLabel = escapeHtml(payload.indicatorTitle || payload.title);

    let header: string;
    if (kind === 'entry_long') {
      header = `🟢 <b>VÀO LỆNH LONG</b> · ${sourceLabel}`;
    } else if (kind === 'entry_short') {
      header = `🔴 <b>VÀO LỆNH SHORT</b> · ${sourceLabel}`;
    } else if (payload.strategyExitReason === 'tp') {
      header = `🎯 <b>CHỐT LỜI (TP) · ${side}</b> · ${sourceLabel}`;
    } else if (payload.strategyExitReason === 'sl') {
      header = `🛑 <b>DỪNG LỖ (SL) · ${side}</b> · ${sourceLabel}`;
    } else if (payload.strategyExitReason === 'be') {
      header = `⚖️ <b>HÒA VỐN (BE) · ${side}</b> · ${sourceLabel}`;
    } else if (payload.strategyExitReason === 'reverse') {
      header = `🔄 <b>ĐẢO CHIỀU · ĐÓNG ${side}</b> · ${sourceLabel}`;
    } else {
      header = `⚪ <b>ĐÓNG LỆNH ${side}</b> · ${sourceLabel}`;
    }

    const lines: string[] = [
      header,
      `<b>Symbol:</b> ${escapeHtml(symbolLine)}`,
    ];

    if (isEntry) {
      if (Number.isFinite(payload.triggerPrice) && payload.triggerPrice > 0) {
        lines.push(`<b>Entry:</b> ${escapeHtml(formatPrice(payload.triggerPrice, payload.symbol))}`);
      }
      if (payload.strategyStopLoss !== undefined && Number.isFinite(payload.strategyStopLoss)) {
        lines.push(`<b>SL:</b> ${escapeHtml(formatPrice(payload.strategyStopLoss, payload.symbol))}`);
      }
      if (payload.strategyTakeProfit !== undefined && Number.isFinite(payload.strategyTakeProfit)) {
        lines.push(`<b>TP:</b> ${escapeHtml(formatPrice(payload.strategyTakeProfit, payload.symbol))}`);
      }
    } else {
      const hasEntry =
        payload.strategyEntryPrice !== undefined &&
        Number.isFinite(payload.strategyEntryPrice) &&
        payload.strategyEntryPrice > 0;
      const hasExit = Number.isFinite(payload.triggerPrice) && payload.triggerPrice > 0;
      if (hasEntry && hasExit) {
        lines.push(
          `<b>Entry:</b> ${escapeHtml(formatPrice(payload.strategyEntryPrice!, payload.symbol))} → <b>Exit:</b> ${escapeHtml(formatPrice(payload.triggerPrice, payload.symbol))}`
        );
      } else if (hasExit) {
        lines.push(`<b>Exit:</b> ${escapeHtml(formatPrice(payload.triggerPrice, payload.symbol))}`);
      }
      if (typeof payload.strategyPnl === 'number' && Number.isFinite(payload.strategyPnl)) {
        const sign = payload.strategyPnl >= 0 ? '+' : '-';
        lines.push(`<b>P&amp;L:</b> ${escapeHtml(`${sign}$${Math.abs(payload.strategyPnl).toFixed(2)}`)}`);
      }
    }

    if (payload.message?.trim()) {
      lines.push('');
      lines.push(escapeHtml(payload.message.trim()));
    }
    lines.push('');
    lines.push(`<i>${escapeHtml(ts)}</i>`);
    return lines.join('\n');
  }

  const emoji =
    payload.strategyAction === 'buy'
      ? '📈'
      : payload.strategyAction === 'sell'
      ? '📉'
      : payload.sourceKind === 'strategy'
      ? '⚡'
      : payload.sourceKind === 'indicator'
      ? '📊'
      : '🔔';

  const lines: string[] = [
    `${emoji} <b>${escapeHtml(payload.title)}</b>`,
    `<b>Symbol:</b> ${escapeHtml(symbolLine)}`,
  ];

  if (payload.indicatorTitle) {
    lines.push(`<b>Source:</b> ${escapeHtml(payload.indicatorTitle)}`);
  }
  if (payload.conditionSummary) {
    lines.push(`<b>Condition:</b> ${escapeHtml(payload.conditionSummary)}`);
  }
  if (Number.isFinite(payload.triggerPrice) && payload.triggerPrice > 0) {
    lines.push(`<b>Price:</b> ${escapeHtml(formatPrice(payload.triggerPrice, payload.symbol))}`);
  }
  if (payload.message?.trim()) {
    lines.push('');
    lines.push(escapeHtml(payload.message.trim()));
  }
  lines.push('');
  lines.push(`<i>${escapeHtml(ts)}</i>`);
  return lines.join('\n');
}

function getTelegramBaseUrls(token: string): string[] {
  const enc = encodeURIComponent(token.trim());
  const direct = `https://api.telegram.org/bot${enc}`;
  return [`/api/telegram/bot${enc}`, direct];
}

async function telegramRequest<T = unknown>(
  botToken: string,
  method: string,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; error?: string }> {
  const token = botToken.trim();
  if (!token) {
    return { ok: false, error: 'Bot Token is required.' };
  }

  const urls = getTelegramBaseUrls(token);
  let lastError = 'Network error contacting Telegram API.';

  for (const base of urls) {
    try {
      const res = await fetch(`${base}/${method}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });

      if (res.status === 404 && base.startsWith('/api/telegram')) {
        // Proxy route not mounted (e.g. static server) — try direct URL
        continue;
      }

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        result?: T;
        description?: string;
      } | null;

      if (data && data.ok) {
        return { ok: true, result: data.result };
      }

      const desc = data?.description || `HTTP ${res.status}`;
      return { ok: false, error: desc };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
      // Try next base URL if available
    }
  }

  return { ok: false, error: lastError };
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  htmlText: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanChatId = chatId.trim();
  if (!cleanChatId) {
    return { ok: false, error: 'Chat ID is required.' };
  }
  const res = await telegramRequest(botToken, 'sendMessage', {
    chat_id: cleanChatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
  return { ok: res.ok, error: res.error };
}

export async function testTelegramConnection(
  botToken: string,
  chatId: string
): Promise<{ ok: boolean; error?: string; botUsername?: string }> {
  const me = await telegramRequest<{ username?: string }>(botToken, 'getMe');
  if (!me.ok) {
    return { ok: false, error: me.error || 'Invalid Bot Token.' };
  }
  const msg = formatTelegramAlertHtml({
    title: 'TradeView Alert Test Connected',
    symbol: 'BTCUSDT',
    interval: '15m',
    sourceKind: 'price',
    conditionSummary: 'Connection test',
    triggerPrice: 0,
    message: '✅ Telegram alerts from TradeView are working!',
    triggeredAt: Date.now(),
  });
  const send = await sendTelegramMessage(botToken, chatId, msg);
  if (!send.ok) {
    return { ok: false, error: send.error || 'Failed to send test message.' };
  }
  return { ok: true, botUsername: me.result?.username };
}

interface TelegramChatInfo {
  id?: number | string;
  title?: string;
  username?: string;
  first_name?: string;
}

interface TelegramUpdateItem {
  message?: { chat?: TelegramChatInfo };
  channel_post?: { chat?: TelegramChatInfo };
  my_chat_member?: { chat?: TelegramChatInfo };
}

export async function detectTelegramChatId(
  botToken: string
): Promise<{ ok: boolean; chatId?: string; chatTitle?: string; error?: string }> {
  const res = await telegramRequest<TelegramUpdateItem[]>(botToken, 'getUpdates');
  if (!res.ok) {
    return { ok: false, error: res.error || 'Could not fetch bot updates.' };
  }
  const updates = Array.isArray(res.result) ? res.result : [];
  for (let i = updates.length - 1; i >= 0; i--) {
    const u = updates[i];
    const chat = u.message?.chat ?? u.channel_post?.chat ?? u.my_chat_member?.chat;
    if (chat && chat.id !== undefined && chat.id !== null) {
      const label =
        chat.title || chat.first_name || (chat.username ? `@${chat.username}` : String(chat.id));
      return { ok: true, chatId: String(chat.id), chatTitle: label };
    }
  }
  return {
    ok: false,
    error: 'No recent messages found. Send /start to your bot in Telegram, then click Auto-detect again.',
  };
}

export type TelegramOrderEventType = 'fill_market' | 'fill_limit' | 'tp' | 'sl';

export interface TelegramOrderPayload {
  event: TelegramOrderEventType;
  broker: 'paper' | 'binance';
  envLabel?: 'LIVE' | 'TESTNET';
  symbol: string;
  side: OrderSide;
  qty: number;
  entryPrice: number;
  exitPrice?: number;
  takeProfit?: number;
  stopLoss?: number;
  pnl?: number;
  pnlPct?: number;
  timestamp?: number;
  dedupKey?: string;
  dedupTtlMs?: number;
}

export function formatTelegramOrderHtml(payload: TelegramOrderPayload): string {
  const sideLabel = payload.side === 'buy' ? 'LONG' : 'SHORT';
  const brokerLabel =
    payload.broker === 'paper'
      ? 'Paper'
      : payload.envLabel
      ? `Binance ${payload.envLabel}`
      : 'Binance';

  let header: string;
  if (payload.event === 'fill_market') {
    const emoji = payload.side === 'buy' ? '🟢' : '🔴';
    header = `${emoji} <b>Order Filled (Market ${sideLabel})</b> · ${brokerLabel}`;
  } else if (payload.event === 'fill_limit') {
    const emoji = payload.side === 'buy' ? '🟢' : '🔴';
    header = `${emoji} <b>Order Filled (Limit ${sideLabel})</b> · ${brokerLabel}`;
  } else if (payload.event === 'tp') {
    header = `🎯 <b>Take Profit (TP) · ${sideLabel}</b> · ${brokerLabel}`;
  } else {
    header = `🛑 <b>Stop Loss (SL) · ${sideLabel}</b> · ${brokerLabel}`;
  }

  const lines: string[] = [
    header,
    `<b>Symbol:</b> ${escapeHtml(payload.symbol)}`,
    `<b>Qty:</b> ${escapeHtml(String(payload.qty))}`,
  ];

  if (payload.event === 'tp' || payload.event === 'sl') {
    const exitP = payload.exitPrice ?? payload.entryPrice;
    lines.push(
      `<b>Entry:</b> ${escapeHtml(formatPrice(payload.entryPrice, payload.symbol))} → <b>Exit:</b> ${escapeHtml(formatPrice(exitP, payload.symbol))}`
    );
    if (typeof payload.pnl === 'number' && Number.isFinite(payload.pnl)) {
      const sign = payload.pnl >= 0 ? '+' : '-';
      const dollarStr = `${sign}$${Math.abs(payload.pnl).toFixed(2)}`;
      const pctStr =
        typeof payload.pnlPct === 'number' && Number.isFinite(payload.pnlPct)
          ? ` (${payload.pnlPct >= 0 ? '+' : ''}${payload.pnlPct.toFixed(2)}%)`
          : '';
      lines.push(`<b>P&amp;L:</b> ${escapeHtml(dollarStr + pctStr)}`);
    }
  } else {
    lines.push(`<b>Entry:</b> ${escapeHtml(formatPrice(payload.entryPrice, payload.symbol))}`);
    if (payload.takeProfit && payload.takeProfit > 0) {
      lines.push(`<b>TP:</b> ${escapeHtml(formatPrice(payload.takeProfit, payload.symbol))}`);
    }
    if (payload.stopLoss && payload.stopLoss > 0) {
      lines.push(`<b>SL:</b> ${escapeHtml(formatPrice(payload.stopLoss, payload.symbol))}`);
    }
  }

  const ts = new Date(payload.timestamp ?? Date.now()).toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  lines.push('');
  lines.push(`<i>${escapeHtml(ts)}</i>`);
  return lines.join('\n');
}

const ORDER_NOTIF_CLAIMS_KEY = 'tradeview-order-notif-claims-v1';
const MAX_ORDER_NOTIF_CLAIMS = 300;
const DEFAULT_ORDER_NOTIF_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ORDER_NOTIF_TTL_MS = 86_400_000;
const localOrderNotifClaims = new Map<string, number>();

function readOrderNotifClaims(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ORDER_NOTIF_CLAIMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

function writeOrderNotifClaims(claims: Record<string, number>, now: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const entries = Object.entries(claims)
      .filter(([, exp]) => typeof exp === 'number' && Number.isFinite(exp) && exp > now)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_ORDER_NOTIF_CLAIMS);
    const compacted: Record<string, number> = {};
    for (const [key, exp] of entries) {
      compacted[key] = exp;
    }
    localStorage.setItem(ORDER_NOTIF_CLAIMS_KEY, JSON.stringify(compacted));
  } catch {
    // Ignore storage quota or access errors
  }
}

function claimLocalOrderNotification(key: string, ttlMs: number): boolean {
  const now = Date.now();
  for (const [k, exp] of localOrderNotifClaims.entries()) {
    if (exp <= now) localOrderNotifClaims.delete(k);
  }
  const localExp = localOrderNotifClaims.get(key);
  if (localExp && localExp > now) {
    return false;
  }

  const stored = readOrderNotifClaims();
  const storedExp = stored[key];
  if (typeof storedExp === 'number' && Number.isFinite(storedExp) && storedExp > now) {
    localOrderNotifClaims.set(key, storedExp);
    return false;
  }

  const exp = now + ttlMs;
  localOrderNotifClaims.set(key, exp);
  stored[key] = exp;
  writeOrderNotifClaims(stored, now);
  return true;
}

export function sendTelegramOrderNotification(
  tg: TelegramConfig | null | undefined,
  payload: TelegramOrderPayload
): void {
  if (!tg || !tg.botToken.trim() || !tg.chatId.trim() || tg.notifyOrders === false) return;
  const html = formatTelegramOrderHtml(payload);
  if (payload.dedupKey) {
    const dedupKey = payload.dedupKey;
    const ttlMs = Math.max(
      5_000,
      Math.min(MAX_ORDER_NOTIF_TTL_MS, Math.round(payload.dedupTtlMs ?? DEFAULT_ORDER_NOTIF_TTL_MS))
    );
    if (!claimLocalOrderNotification(dedupKey, ttlMs)) return;
    void (async () => {
      const claimed = await claimAlertTriggerOnServer(dedupKey, ttlMs);
      if (!claimed) return;
      await sendTelegramMessage(tg.botToken, tg.chatId, html);
    })().catch(() => null);
    return;
  }
  void sendTelegramMessage(tg.botToken, tg.chatId, html).catch(() => null);
}

interface BinanceDedupMark {
  markedAt: number;
  exp: number;
}

const BINANCE_DEDUP_TTL_MS = 120_000;
const BINANCE_MANUAL_CLOSE_STORAGE_KEY = 'tradeview-binance-manual-close-v1';
const BINANCE_BOT_FILL_STORAGE_KEY = 'tradeview-binance-bot-fill-v1';
const binanceManualCloseMarks = new Map<string, BinanceDedupMark>();
const binanceBotFillMarks = new Map<string, BinanceDedupMark>();

function pruneExpiredMarks(map: Map<string, BinanceDedupMark>, now: number): void {
  for (const [k, mark] of map.entries()) {
    if (!mark || mark.exp <= now) map.delete(k);
  }
}

function readStoredMarks(storageKey: string, now: number): Record<string, BinanceDedupMark> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, BinanceDedupMark> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        v &&
        typeof v === 'object' &&
        typeof (v as BinanceDedupMark).markedAt === 'number' &&
        typeof (v as BinanceDedupMark).exp === 'number' &&
        (v as BinanceDedupMark).exp > now
      ) {
        result[k] = {
          markedAt: (v as BinanceDedupMark).markedAt,
          exp: (v as BinanceDedupMark).exp,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredMarks(
  storageKey: string,
  marks: Record<string, BinanceDedupMark>,
  now: number
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const valid: Record<string, BinanceDedupMark> = {};
    for (const [k, m] of Object.entries(marks)) {
      if (m && m.exp > now) valid[k] = m;
    }
    localStorage.setItem(storageKey, JSON.stringify(valid));
  } catch {
    // Ignore storage quota or access errors
  }
}

function setBinanceDedupMark(
  map: Map<string, BinanceDedupMark>,
  storageKey: string,
  key: string,
  now: number
): void {
  pruneExpiredMarks(map, now);
  const mark: BinanceDedupMark = { markedAt: now, exp: now + BINANCE_DEDUP_TTL_MS };
  map.set(key, mark);
  const stored = readStoredMarks(storageKey, now);
  stored[key] = mark;
  writeStoredMarks(storageKey, stored, now);
}

function getBinanceDedupMark(
  map: Map<string, BinanceDedupMark>,
  storageKey: string,
  key: string,
  now: number
): BinanceDedupMark | null {
  pruneExpiredMarks(map, now);
  const mem = map.get(key);
  if (mem && mem.exp > now) return mem;
  const stored = readStoredMarks(storageKey, now);
  const fromStorage = stored[key];
  if (fromStorage && fromStorage.exp > now) {
    map.set(key, fromStorage);
    return fromStorage;
  }
  return null;
}

export function markBinanceManualClose(symbol: string, positionSide?: string): void {
  const now = Date.now();
  const key = `${symbol.toUpperCase()}:${(positionSide || 'BOTH').toUpperCase()}`;
  setBinanceDedupMark(binanceManualCloseMarks, BINANCE_MANUAL_CLOSE_STORAGE_KEY, key, now);
}

export function consumeBinanceManualClose(
  symbol: string,
  positionSide?: string,
  posUpdateTime?: number
): boolean {
  const now = Date.now();
  const symU = symbol.toUpperCase();
  const sideU = (positionSide || 'BOTH').toUpperCase();
  const matches = (mark: BinanceDedupMark | null): boolean =>
    Boolean(
      mark &&
        mark.exp > now &&
        (!posUpdateTime || posUpdateTime <= 0 || mark.markedAt >= posUpdateTime - 5_000)
    );
  const exactKey = `${symU}:${sideU}`;
  if (
    matches(
      getBinanceDedupMark(binanceManualCloseMarks, BINANCE_MANUAL_CLOSE_STORAGE_KEY, exactKey, now)
    )
  ) {
    return true;
  }
  if (sideU !== 'BOTH') {
    const bothKey = `${symU}:BOTH`;
    if (
      matches(
        getBinanceDedupMark(
          binanceManualCloseMarks,
          BINANCE_MANUAL_CLOSE_STORAGE_KEY,
          bothKey,
          now
        )
      )
    ) {
      return true;
    }
  }
  return false;
}

export function markBinanceBotFill(symbol: string, side: OrderSide): void {
  const now = Date.now();
  const key = `${symbol.toUpperCase()}:${side}`;
  setBinanceDedupMark(binanceBotFillMarks, BINANCE_BOT_FILL_STORAGE_KEY, key, now);
}

export function consumeBinanceBotFill(
  symbol: string,
  side: OrderSide,
  posUpdateTime?: number
): boolean {
  const now = Date.now();
  const key = `${symbol.toUpperCase()}:${side}`;
  const mark = getBinanceDedupMark(binanceBotFillMarks, BINANCE_BOT_FILL_STORAGE_KEY, key, now);
  return Boolean(
    mark &&
      mark.exp > now &&
      (!posUpdateTime || posUpdateTime <= 0 || posUpdateTime <= mark.markedAt + 30_000)
  );
}
