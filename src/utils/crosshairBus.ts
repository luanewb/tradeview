import type { CrosshairSyncPayload } from '../types/trading';

type CrosshairListener = (payload: CrosshairSyncPayload) => void;

const listeners = new Set<CrosshairListener>();

export function subscribeCrosshair(cb: CrosshairListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function emitCrosshair(payload: CrosshairSyncPayload): void {
  listeners.forEach((cb) => cb(payload));
}
