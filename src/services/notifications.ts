import type { AlertSourceKind, Interval } from '../types/trading';
import { formatAlertInterval } from '../utils/alerts';
import { formatPrice } from '../utils/indicators';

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
}

export function formatTelegramAlertHtml(payload: TelegramAlertPayload): string {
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
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.port === '5173' ||
      window.location.port === '4173');
  if (isLocal) {
    return [`/api/telegram/bot${enc}`, direct];
  }
  return [direct];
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
