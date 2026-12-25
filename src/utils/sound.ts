let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          try {
            const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(0);
          } catch {
            // Ignore silent warm-up errors
          }
        })
        .catch(() => {});
    }
  } catch {
    // Ignore audio unlock errors
  }
}

export function initAudioUnlock(): () => void {
  const handler = () => {
    if (!audioCtx || audioCtx.state === 'suspended') {
      unlockAudio();
    }
  };
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  window.addEventListener('pointerdown', handler, opts);
  window.addEventListener('keydown', handler, opts);
  window.addEventListener('touchstart', handler, opts);
  return () => {
    window.removeEventListener('pointerdown', handler, opts);
    window.removeEventListener('keydown', handler, opts);
    window.removeEventListener('touchstart', handler, opts);
  };
}

function scheduleChime(ctx: AudioContext, type: 'alert' | 'order'): void {
  try {
    const now = ctx.currentTime + 0.01;
    if (type === 'alert') {
      const notes = [880, 1174.66, 1396.91];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.13;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.28, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);

        const harm = ctx.createOscillator();
        const harmGain = ctx.createGain();
        harm.type = 'triangle';
        harm.frequency.setValueAtTime(freq * 2, start);
        harmGain.gain.setValueAtTime(0.0001, start);
        harmGain.gain.linearRampToValueAtTime(0.06, start + 0.015);
        harmGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
        harm.connect(harmGain);
        harmGain.connect(ctx.destination);
        harm.start(start);
        harm.stop(start + 0.45);
      });
    } else {
      const notes = [587.33, 880];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.33);
      });
    }
  } catch {
    // Ignore audio errors when autoplay is blocked
  }
}

export function playChime(type: 'alert' | 'order' = 'alert'): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            scheduleChime(ctx, type);
          }
        })
        .catch(() => {});
    } else if (ctx.state === 'running') {
      scheduleChime(ctx, type);
    }
  } catch {
    // Ignore audio errors when autoplay is blocked
  }
}
