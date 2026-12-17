// Время выступления в день фестиваля, по Москве.
export type PreferredTime = { from: string; to: string };

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parsePreferredTime(value: unknown): PreferredTime | null {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (!value || typeof value !== 'object') return null;
  const { from, to } = value as Partial<PreferredTime>;
  if (typeof from !== 'string' || typeof to !== 'string' ||
      !clock.test(from) || !clock.test(to) || from >= to) return null;
  return { from, to };
}

export function validDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 1440;
}
