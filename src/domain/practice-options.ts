export const TIME_LIMIT_PRESETS = [10, 15, 20, 30, 45, 60, 90, 120] as const;
export const DEFAULT_TIME_LIMIT_MINUTES = 30;
export const MIN_TIME_LIMIT_MINUTES = 1;
export const MAX_TIME_LIMIT_MINUTES = 240;

export function normalizeTimeLimitMinutes(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  const minutes = Math.floor(n);
  if (minutes < MIN_TIME_LIMIT_MINUTES || minutes > MAX_TIME_LIMIT_MINUTES) return undefined;
  return minutes;
}

export function formatTimeRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
