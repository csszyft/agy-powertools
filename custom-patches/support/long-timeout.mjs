import { performance } from 'node:perf_hooks';

const MAX_TIMER_DELAY_MS = 0x7fff_ffff;

export function normalizeTimeoutMs(raw, fallback = 0, minimum = 1) {
  if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') return fallback;
  const ms = Math.floor(Number(raw));
  return Number.isSafeInteger(ms) && ms >= 0 ? (ms === 0 ? 0 : Math.max(minimum, ms)) : fallback;
}

// Node treats delays larger than a signed 32-bit integer as 1 ms. Rearm in bounded
// slices against a monotonic clock, so suspension or a slow event loop cannot extend the deadline.
export function setLongTimeout(callback, delayMs) {
  const delay = normalizeTimeoutMs(delayMs);
  if (!delay) return null;
  const start = performance.now();
  let timer;
  let cancelled = false;
  let unref = false;
  const schedule = remaining => {
    timer = setTimeout(() => {
      if (cancelled) return;
      const left = delay - (performance.now() - start);
      if (left > 0) schedule(left);
      else { timer = undefined; callback(); }
    }, Math.max(1, Math.min(MAX_TIMER_DELAY_MS, Math.ceil(remaining))));
    if (unref) timer.unref?.();
  };
  schedule(delay);
  return {
    cancel() { cancelled = true; clearTimeout(timer); },
    unref() { unref = true; timer?.unref?.(); }
  };
}
