export const IST = "Asia/Kolkata";
export const PLAN_START = "2026-12-12";
export const PLAN_END = "2027-03-31";
export const SUBJECTS: Record<number, { name: string; short: string; tone: string }> = {
  1: { name: "Engineering", short: "ENG", tone: "violet" }, 2: { name: "Mathematics", short: "MATH", tone: "green" },
  3: { name: "Physics", short: "PHY", tone: "amber" }, 4: { name: "Chemistry", short: "CHEM", tone: "blue" },
};
/** Today's date in the student's timezone (default IST): never the browser's local date. */
export const todayISO = (tz = IST) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const addDaysISO = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const mondayOf = (iso: string) => { const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; return addDaysISO(iso, -dow); };
export const fmtDate = (iso: string, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
export const monthLabel = (iso: string) => fmtDate(iso, { month: "long", year: "numeric" });
export const hhmm = (t?: string | null) => (t ? t.slice(0, 5) : "");
export const fmtDuration = (sec: number) => { const s = Math.max(0, Math.round(sec)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`; };
export const clock = (sec: number) => { const s = Math.max(0, Math.floor(sec)); return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const pct = (n: number | null | undefined) => (n == null ? "–" : `${Math.round(n)}%`);
export const daysUntil = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayISO()}T00:00:00Z`)) / 86400000);
