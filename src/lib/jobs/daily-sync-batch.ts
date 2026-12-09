/**
 * v4.95.1 — daily-sync in bounded batches (pure part, unit-tested).
 *
 * The old /api/cron/daily-sync did everything in one request (legacy fetch +
 * compliance recompute for every active client, ~294) and hit Cloudflare's
 * 100 s limit (HTTP 524). Now each call does one stage, a bounded batch, and
 * returns `next` (a cursor) until the stage is finished; the workflow loops.
 */

export type DailySyncStage = "prep" | "legacy" | "compliance";

export interface DailySyncParams {
  stage: DailySyncStage;
  cursor: string | null;
  limit: number;
}

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 50;
/** Stop starting new clients after this many ms (Cloudflare cuts at 100 s). */
export const BATCH_BUDGET_MS = 60_000;

export function parseDailySyncParams(sp: URLSearchParams): DailySyncParams {
  const st = sp.get("stage");
  const stage: DailySyncStage = st === "compliance" || st === "legacy" ? st : "prep";
  const rawCursor = sp.get("cursor");
  const cursor = rawCursor && /^[A-Za-z0-9_-]{1,64}$/.test(rawCursor) ? rawCursor : null;
  const n = Number.parseInt(sp.get("limit") ?? "", 10);
  const limit = Number.isFinite(n) ? Math.min(MAX_LIMIT, Math.max(1, n)) : DEFAULT_LIMIT;
  return { stage, cursor, limit };
}

export interface BatchResult {
  processed: number;
  failed: number;
  /** id to resume after, or null when the stage is finished. */
  next: string | null;
}

/**
 * Process ids (already sorted ascending, already cut to `limit`) one by one,
 * stopping early when the time budget is used. `more` = the DB had more rows
 * beyond this page. Never throws: a failing item is counted and skipped.
 */
export async function runBatch(
  ids: string[],
  more: boolean,
  fn: (id: string) => Promise<void>,
  opts: { budgetMs?: number; now?: () => number } = {},
): Promise<BatchResult> {
  const budget = opts.budgetMs ?? BATCH_BUDGET_MS;
  const now = opts.now ?? Date.now;
  const start = now();
  let processed = 0;
  let failed = 0;
  let last: string | null = null;
  for (const id of ids) {
    if (processed > 0 && now() - start >= budget) {
      return { processed, failed, next: last };
    }
    try {
      await fn(id);
    } catch {
      failed++;
    }
    processed++;
    last = id;
  }
  return { processed, failed, next: more ? last : null };
}

/**
 * Error text safe to print in a public CI log: one line, at most 200 chars,
 * with bearer tokens, key=value secrets and long token-like strings masked.
 */
export function sanitizeError(e: unknown): string {
  let m = e instanceof Error ? e.message : typeof e === "string" ? e : e == null ? "unknown error" : String(e);
  m = m.replace(/\s+/g, " ").trim();
  m = m.replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, "Bearer ***");
  m = m.replace(/((?:access_token|refresh_token|token|api[_-]?key|apikey|secret|password|authorization|cookie|li_at|auth_token)["']?\s*[:=]\s*["']?)[^"'\s,&;}]+/gi, "$1***");
  m = m.replace(/[A-Za-z0-9_\-.]{32,}/g, "***");
  return m.length > 200 ? m.slice(0, 197) + "..." : m || "unknown error";
}

export type FailureKind = "skipped" | "rate_limited" | "failed";

/**
 * v4.95.3: what a legacy-fetch error text means. "skipped" = nothing to do (the
 * workspace has no X session, so X is deliberately not fetched); "rate_limited"
 * = X answered 429, nothing wrong with the account; "failed" = needs a look.
 */
export function classifyFailure(platform: string, error: string): FailureKind {
  if (platform === "TWITTER" && /^Skipped — no working X/.test(error)) return "skipped";
  if (platform === "TWITTER" && /rate limit|\(429\)/i.test(error)) return "rate_limited";
  return "failed";
}
