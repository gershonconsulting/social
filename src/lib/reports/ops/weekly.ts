import { isWeekendReportDay } from "../et-days";

/**
 * v4.80.0 — Olivier 2026-11-18: "Let's make the client report weekly rather than daily."
 * Each client workspace's Competitive report goes out once a week, on Monday
 * (America/New_York; Friday until v4.100.0, Olivier 2026-12-25), in line with the weekly client pack. Gershon's own daily
 * reports (Collection, Posting, Competitive, Intelligence) are unchanged.
 */
export const CLIENT_REPORT_WEEKDAY = "Mon";

/** Weekday (Mon..Sun) of a moment in New York time, independent of the machine TZ. */
export function etWeekday(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(d);
}

/** True when today (ET) is the day the weekly client reports go out. */
export function isClientReportDay(d: Date = new Date()): boolean {
  return etWeekday(d) === CLIENT_REPORT_WEEKDAY;
}

/**
 * What the morning cron (POST /api/report/daily, 11:41 UTC every day) sends.
 * v4.100.4: decided separately. The brief covers YESTERDAY and is skipped for a Saturday or Sunday
 * (Olivier 2026-12-07); the client reports go out TODAY if it is Monday. A Monday run covers Sunday,
 * so one shared weekend exit silently dropped every client report on 2026-12-28.
 */
export function morningRun(now: Date = new Date(), opts: { weekend?: boolean; force?: boolean } = {}): { brief: boolean; clientReports: boolean } {
  return { brief: !!opts.weekend || !isWeekendReportDay(1, now), clientReports: !!opts.force || isClientReportDay(now) };
}
