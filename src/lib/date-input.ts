/**
 * What date, month and time fields hold and show (2026-12-29). They hold what the browser's own fields hold
 * ("2026-01-05", "2026-01", "21:00", "" for none) and show it as the rest of the app does ("5 Jan 2026"). The
 * arithmetic runs in UTC, so no device's time zone can shift a day. Month names are written out here, because browsers
 * and the server do not all shorten them alike.
 */

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const SHORT_MONTHS = MONTH_NAMES.map((name) => (name === "September" ? "Sept" : name.slice(0, 3)));

/** Monday first, as school weeks run. */
export const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoOf = (date: Date) => date.toISOString().slice(0, 10);
const two = (n: number) => String(n).padStart(2, "0");

/** Today on this device. */
export function deviceToday(now = new Date()): string {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function shiftDay(iso: string, by: number): string {
  const date = utc(iso);
  date.setUTCDate(date.getUTCDate() + by);
  return isoOf(date);
}

export function shiftMonth(month: string, by: number): string {
  const date = utc(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return isoOf(date).slice(0, 7);
}

/** The same day some months on, or the last day of a month too short for it. */
export function shiftDayByMonths(iso: string, by: number): string {
  const month = shiftMonth(iso.slice(0, 7), by);
  const days = monthDays(month);
  return days[Math.min(Number(iso.slice(8)), days.length) - 1]!;
}

function monthDays(month: string): string[] {
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${two(i + 1)}`);
}

/** Six weeks of cells, Monday first, blank outside the month: always six, so the calendar keeps its height. */
export function monthCells(month: string): (string | null)[] {
  const blanks = (utc(`${month}-01`).getUTCDay() + 6) % 7;
  const cells = [...Array.from({ length: blanks }, () => null), ...monthDays(month)];
  return Array.from({ length: 42 }, (_, i) => cells[i] ?? null);
}

/** A real day only: 30 February is not one. */
function day(year: number, month: number, date: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || date < 1) return null;
  const d = new Date(Date.UTC(year, month - 1, date));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === date ? isoOf(d) : null;
}

/** "26" is 2026 and "90" is 1990: at most ten years ahead. Without one, this year. */
function yearOf(text: string | undefined, today: string): number {
  const now = Number(today.slice(0, 4));
  if (!text) return now;
  if (text.length > 2) return Number(text);
  const full = 2000 + Number(text);
  return full > now + 10 ? full - 100 : full;
}

/** 1 to 12, or 0 when it is not a month ("sep", "sept", "september"). */
function monthOf(text: string): number {
  return text.length < 3 ? 0 : MONTH_NAMES.findIndex((name) => name.toLowerCase().startsWith(text)) + 1;
}

/** A typed date, the day first as in Ghana: "5/1/2026", "5/1/26", "5 Jan 2026", "Jan 5" (this year), "2026-01-05". */
export function parseDate(text: string, today = deviceToday()): string | null {
  const t = text.trim().toLowerCase();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return day(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{4}|\d{2}))?$/.exec(t);
  if (m) return day(yearOf(m[3], today), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[\s-]*([a-z]{3,9})\.?,?(?:[\s-]*(\d{4}|\d{2}))?$/.exec(t);
  if (m) return day(yearOf(m[3], today), monthOf(m[2]!), Number(m[1]));
  m = /^([a-z]{3,9})\.?\s*(\d{1,2})(?:,?\s+(\d{4}|\d{2}))?$/.exec(t);
  if (m) return day(yearOf(m[3], today), monthOf(m[1]!), Number(m[2]));
  return null;
}

/** A typed month: "1/2026", "Jan 2026", "January" (this year) or "2026-01". */
export function parseMonth(text: string, today = deviceToday()): string | null {
  const t = text.trim().toLowerCase();
  let m = /^(\d{4})-(\d{1,2})$/.exec(t);
  if (m) return day(Number(m[1]), Number(m[2]), 1)?.slice(0, 7) ?? null;
  m = /^(\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(t);
  if (m) return day(yearOf(m[2], today), Number(m[1]), 1)?.slice(0, 7) ?? null;
  m = /^([a-z]{3,9})\.?(?:\s*(\d{4}|\d{2}))?$/.exec(t);
  if (m) return day(yearOf(m[2], today), monthOf(m[1]!), 1)?.slice(0, 7) ?? null;
  return null;
}

/** A typed time: "9", "9pm", "9:30 pm", "930pm" or "21:00". */
export function parseTime(text: string): string | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?(?::\d{2})?\s*(?:([ap])\.?m?\.?)?$/.exec(text.trim().toLowerCase());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (minute > 59) return null;
  if (m[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m[3] === "p" ? 12 : 0);
  } else if (hour > 23) return null;
  return `${two(hour)}:${two(minute)}`;
}

/** "5 Jan 2026". What is not a date is shown as it is, so a mistake can be seen and corrected. */
export function dateText(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const month = m && SHORT_MONTHS[Number(m[2]) - 1];
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : value;
}

/** "January 2026". */
export function monthText(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  const month = m && MONTH_NAMES[Number(m[2]) - 1];
  return m && month ? `${month} ${m[1]}` : value;
}

/** "Monday, 5 January 2026", for assistive technology. */
export function fullDateText(iso: string): string {
  const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][
    utc(iso).getUTCDay()
  ];
  return `${weekday}, ${Number(iso.slice(8))} ${monthText(iso.slice(0, 7))}`;
}

/** What the list of times offers: every quarter of an hour. Any other minute can be typed. */
export const DAY_TIMES: readonly string[] = Array.from(
  { length: 96 },
  (_, i) => `${two(Math.floor(i / 4))}:${two((i % 4) * 15)}`,
);

/** "9:00 pm" for "21:00", as times read in the rest of the app. */
export function timeText(value: string): string {
  const m = /^(\d{2}):(\d{2})/.exec(value);
  if (!m) return value;
  const hour = Number(m[1]);
  return `${hour % 12 || 12}:${m[2]} ${hour < 12 ? "am" : "pm"}`;
}
