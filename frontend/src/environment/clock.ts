export type TimeOfDay = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'evening' | 'dusk' | 'night';

/** Representative hour used when a time of day is chosen manually. */
export const TIME_HOURS: Record<TimeOfDay, number> = {
  dawn: 6,
  morning: 8.5,
  midday: 12,
  afternoon: 15,
  evening: 17.4,
  dusk: 18.6,
  night: 22,
};

export function periodForHour(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 14) return 'midday';
  if (hour >= 14 && hour < 16.5) return 'afternoon';
  if (hour >= 16.5 && hour < 18) return 'evening';
  if (hour >= 18 && hour < 19) return 'dusk';
  return 'night';
}

export function colomboNow(): { hour: number; period: TimeOfDay; formatted: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Colombo',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = (get('hour') % 24) + get('minute') / 60;
  const formatted = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Colombo',
  }).format(now);
  return { hour, period: periodForHour(hour), formatted };
}
