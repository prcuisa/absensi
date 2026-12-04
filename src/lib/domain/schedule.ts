import { TZDate } from "@date-fns/tz";

export interface ShiftLike {
  id: string;
  name: string;
  /** "HH:MM" or "HH:MM:SS" local wall-clock time in the organization's timezone */
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  earlyLeaveGraceMinutes: number;
  /** ISO weekdays, 1 = Monday … 7 = Sunday */
  workingDays: number[];
}

export interface ShiftWindow {
  /** Calendar date (YYYY-MM-DD) the attendance belongs to, in the org timezone. */
  workDate: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  isWorkingDay: boolean;
  isOvernight: boolean;
}

function parseTime(t: string): { h: number; m: number } {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(t.trim());
  if (!match) throw new Error(`Invalid time: ${t}`);
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) throw new Error(`Invalid time: ${t}`);
  return { h, m };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of an instant in the given timezone. */
export function localDateString(instant: Date, timeZone: string): string {
  const z = new TZDate(instant.getTime(), timeZone);
  return `${z.getFullYear()}-${pad(z.getMonth() + 1)}-${pad(z.getDate())}`;
}

/** ISO weekday (1..7) of a YYYY-MM-DD calendar date. */
function isoWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Instant for a wall-clock time on a calendar date in a timezone (DST-safe). */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const { h, m } = parseTime(time);
  return new Date(new TZDate(y, mo - 1, d, h, m, 0, 0, timeZone).getTime());
}

function windowFor(workDate: string, shift: ShiftLike, timeZone: string): ShiftWindow {
  const start = parseTime(shift.startTime);
  const end = parseTime(shift.endTime);
  const isOvernight = end.h * 60 + end.m <= start.h * 60 + start.m;
  return {
    workDate,
    scheduledStart: zonedInstant(workDate, shift.startTime, timeZone),
    scheduledEnd: zonedInstant(isOvernight ? addDays(workDate, 1) : workDate, shift.endTime, timeZone),
    isWorkingDay: shift.workingDays.includes(isoWeekday(workDate)),
    isOvernight,
  };
}

/**
 * Resolves which shift occurrence a check-in at `now` belongs to.
 *
 * For an overnight shift (e.g. 22:00–06:00) a check-in at 01:30 belongs to the
 * shift that started the previous calendar day, as long as that day was a
 * working day and we are still before the shift's end.
 */
export function resolveShiftWindow(now: Date, shift: ShiftLike, timeZone: string): ShiftWindow {
  const today = localDateString(now, timeZone);
  const todayWindow = windowFor(today, shift, timeZone);
  if (todayWindow.isOvernight) {
    const yesterday = windowFor(addDays(today, -1), shift, timeZone);
    if (now < yesterday.scheduledEnd && yesterday.isWorkingDay) return yesterday;
  }
  return todayWindow;
}

/** Minutes late, 0 when within the grace period. Mirrors record_attendance_event(). */
export function lateMinutes(checkInAt: Date, scheduledStart: Date, graceMinutes: number): number {
  const late = Math.floor((checkInAt.getTime() - scheduledStart.getTime()) / 60_000);
  return late > graceMinutes ? late : 0;
}

/** Minutes left early, 0 when within the grace period. Mirrors record_attendance_event(). */
export function earlyLeaveMinutes(checkOutAt: Date, scheduledEnd: Date, graceMinutes: number): number {
  if (checkOutAt >= scheduledEnd) return 0;
  const early = Math.floor((scheduledEnd.getTime() - checkOutAt.getTime()) / 60_000);
  return early > graceMinutes ? early : 0;
}

/** Net worked seconds of a session (check-in → check-out/now, minus breaks). */
export function workedSeconds(args: {
  checkInAt: Date | null;
  checkOutAt: Date | null;
  breakSeconds: number;
  breakStartedAt: Date | null;
  now: Date;
}): number {
  if (!args.checkInAt) return 0;
  const end = args.checkOutAt ?? args.now;
  const openBreak = args.breakStartedAt && !args.checkOutAt ? (args.now.getTime() - args.breakStartedAt.getTime()) / 1000 : 0;
  const total = (end.getTime() - args.checkInAt.getTime()) / 1000 - args.breakSeconds - openBreak;
  return Math.max(0, Math.floor(total));
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}j ${pad(m)}m`;
}
