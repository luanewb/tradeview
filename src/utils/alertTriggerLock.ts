const ALERT_TRIGGER_CLAIMS_KEY = 'tradeview-alert-trigger-claims-v1';
const CLAIM_RETENTION_MS = 120_000;
const MAX_CLAIMS = 200;

const localClaims = new Map<string, number>();

function pruneLocalClaims(now: number): void {
  for (const [key, ts] of localClaims.entries()) {
    if (!Number.isFinite(ts) || now - ts > CLAIM_RETENTION_MS) {
      localClaims.delete(key);
    }
  }
}

function readStoredClaims(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ALERT_TRIGGER_CLAIMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

function writeStoredClaims(claims: Record<string, number>, now: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const entries = Object.entries(claims)
      .filter(([, ts]) => typeof ts === 'number' && Number.isFinite(ts) && now - ts <= CLAIM_RETENTION_MS)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_CLAIMS);
    const compacted: Record<string, number> = {};
    for (const [key, ts] of entries) {
      compacted[key] = ts;
    }
    localStorage.setItem(ALERT_TRIGGER_CLAIMS_KEY, JSON.stringify(compacted));
  } catch {
    // Ignore storage quota or access errors
  }
}

/**
 * Attempts to claim an alert trigger across open browser tabs.
 * Returns true if this tab should fire the alert, false if another tab (or this tab) already claimed it within windowMs.
 */
export function claimAlertTrigger(claimKey: string, windowMs: number, now = Date.now()): boolean {
  pruneLocalClaims(now);

  const localTs = localClaims.get(claimKey);
  if (localTs !== undefined && now - localTs < windowMs) {
    return false;
  }

  const stored = readStoredClaims();
  const storedTs = stored[claimKey];
  if (typeof storedTs === 'number' && Number.isFinite(storedTs) && now - storedTs < windowMs) {
    localClaims.set(claimKey, storedTs);
    return false;
  }

  localClaims.set(claimKey, now);
  stored[claimKey] = now;
  writeStoredClaims(stored, now);
  return true;
}

export function recordRemoteAlertTriggerClaim(claimKey: string, triggeredAt = Date.now()): void {
  pruneLocalClaims(triggeredAt);
  localClaims.set(claimKey, triggeredAt);
  const stored = readStoredClaims();
  const prev = stored[claimKey];
  if (typeof prev !== 'number' || !Number.isFinite(prev) || triggeredAt > prev) {
    stored[claimKey] = triggeredAt;
    writeStoredClaims(stored, triggeredAt);
  }
}
