/**
 * Collected vs Posted (v4.88.0) — pure half, no DB import, unit-tested.
 *
 * WHY. Olivier 2026-11-30: "I don't understand if we collect or if the company
 * does not post content." One empty cell meant two things. This splits them:
 *   Collected = did OUR collector read the company that day? (our problem)
 *   Posted    = what the company published — judged only on days we read it.
 * A company we did not read is never called "silent": it is "unknown".
 *
 * Inputs are already-fetched rows: one SyncJob per company per ingest batch
 * (written by recordExtensionSyncLog, kept 14 days) and post counts per
 * company per ET day.
 */

export const TRACKING_TZ = "America/New_York";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TRACKING_TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD of an instant, in ET. */
export function etKeyOf(d: Date): string {
  return dayFmt.format(d);
}

/** The last `n` ET day keys, oldest first, ending today. */
export function lastDayKeys(n: number, now: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(etKeyOf(new Date(now.getTime() - i * 86_400_000)));
  // Two instants 24h apart can land on the same ET key around DST: dedupe.
  return [...new Set(out)];
}

export type DayState = "read" | "failed" | "notread";

export interface GridClient {
  id: string;
  name: string;
  clientType: string;
}

export interface SyncRow {
  clientId: string;
  startedAt: Date;
  status: string; // COMPLETED | PARTIAL | FAILED
  errorLogJson: string | null;
}

export interface PostCount {
  clientId: string;
  dayKey: string;
  count: number;
}

export type CollectedVerdict = "ok" | "gap" | "never";
export type PostedVerdict = "posting" | "slowing" | "silent" | "unknown";

export interface GridRow {
  id: string;
  name: string;
  clientType: string;
  days: Array<{ key: string; state: DayState; posts: number }>;
  readDays: number;
  /** Days in a row, ending today, with no successful read. */
  currentGap: number;
  lastReadKey: string | null;
  lastError: string | null;
  collected: CollectedVerdict;
  postsInWindow: number;
  lastPostKey: string | null;
  daysSinceLastPost: number | null;
  posted: PostedVerdict;
}

function firstError(json: string | null): string | null {
  if (!json) return null;
  try {
    const arr = JSON.parse(json);
    if (Array.isArray(arr) && arr.length) return String(arr[0]).slice(0, 200);
  } catch {}
  return null;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
}

/**
 * Build one row per company.
 * `lastPostKeys` = each company's most recent post date ever (any age), so
 * "silent 60 days" still reads right beyond the 14-day window.
 */
export function buildGrid(
  clients: GridClient[],
  syncRows: SyncRow[],
  posts: PostCount[],
  lastPostKeys: Record<string, string | null>,
  dayKeys: string[],
): GridRow[] {
  const today = dayKeys[dayKeys.length - 1];
  const state = new Map<string, DayState>();
  const lastErr = new Map<string, { at: number; msg: string }>();
  for (const r of syncRows) {
    const k = `${r.clientId}|${etKeyOf(r.startedAt)}`;
    const ok = r.status !== "FAILED";
    if (ok) state.set(k, "read");
    else if (state.get(k) !== "read") state.set(k, "failed");
    const msg = firstError(r.errorLogJson);
    if (msg) {
      const prev = lastErr.get(r.clientId);
      if (!prev || prev.at < r.startedAt.getTime()) lastErr.set(r.clientId, { at: r.startedAt.getTime(), msg });
    }
  }
  const postMap = new Map<string, number>();
  for (const p of posts) postMap.set(`${p.clientId}|${p.dayKey}`, (postMap.get(`${p.clientId}|${p.dayKey}`) ?? 0) + p.count);

  return clients.map((c) => {
    const days = dayKeys.map((key) => ({
      key,
      state: state.get(`${c.id}|${key}`) ?? ("notread" as DayState),
      posts: postMap.get(`${c.id}|${key}`) ?? 0,
    }));
    const readDays = days.filter((d) => d.state === "read").length;
    let currentGap = 0;
    for (let i = days.length - 1; i >= 0 && days[i].state !== "read"; i--) currentGap++;
    // Today's run may simply not have happened yet: don't count today alone as a gap.
    if (currentGap === 1 && days[days.length - 1].state === "notread") currentGap = 0;
    const lastRead = [...days].reverse().find((d) => d.state === "read");
    const collected: CollectedVerdict = readDays === 0 ? "never" : currentGap >= 2 ? "gap" : "ok";

    const lastPostKey = lastPostKeys[c.id] ?? null;
    const daysSinceLastPost = lastPostKey ? Math.max(0, daysBetween(lastPostKey, today)) : null;
    let posted: PostedVerdict;
    if (collected !== "ok") posted = "unknown";
    else if (daysSinceLastPost === null || daysSinceLastPost > 30) posted = "silent";
    else if (daysSinceLastPost > 14) posted = "slowing";
    else posted = "posting";

    return {
      id: c.id,
      name: c.name,
      clientType: c.clientType,
      days,
      readDays,
      currentGap,
      lastReadKey: lastRead?.key ?? null,
      lastError: collected === "ok" ? null : lastErr.get(c.id)?.msg ?? null,
      collected,
      postsInWindow: days.reduce((s, d) => s + d.posts, 0),
      lastPostKey,
      daysSinceLastPost,
      posted,
    };
  });
}
