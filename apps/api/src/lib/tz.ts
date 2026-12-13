/** Date/time helpers. All "today" logic is done in the student's timezone (default Asia/Kolkata), never the server's. */
export const DEFAULT_TZ = "Asia/Kolkata";
export function isValidTz(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
export const todayIn = (tz = DEFAULT_TZ, d = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export function secondsOfDayIn(tz = DEFAULT_TZ, d = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return g("hour") * 3600 + g("minute") * 60 + g("second");
}
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export const timeToSeconds = (t: string): number => { const [h = 0, m = 0, s = 0] = t.split(":").map(Number); return h * 3600 + m * 60 + s; };

/**
 * Planned seconds for a timetable entry. If the student starts late (inside the entry's window today),
 * only the remaining time is planned. Returns null when the entry has no start/end time.
 */
export function plannedSecondsForEntry(
  e: { entry_date: string; start_time: string | null; end_time: string | null },
  today: string, nowSec: number,
): number | null {
  if (!e.start_time || !e.end_time) return null;
  const start = timeToSeconds(e.start_time), end = timeToSeconds(e.end_time);
  if (end <= start) return null;
  if (e.entry_date === today && nowSec >= start && nowSec < end) return Math.max(end - nowSec, 60);
  return end - start;
}
