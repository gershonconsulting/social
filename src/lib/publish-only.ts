/**
 * Publish-only rule for "our work" (Olivier, 2026-12-01 and 2026-12-09:
 * "we should only consider the content we create from Publish; content created
 * by the company is not part of our job" and "Attainment too").
 *
 * From PUBLISH_ONLY_FROM on, a CAMPAIGN or INTERNAL company's post counts as
 * OUR work only when a Publish delivery (ScheduledPost POSTED) matches it. Posts
 * the company made itself stay available as `companyPosts`, never in our numbers.
 * Days before the cut-over keep the old rule (every collected post).
 *
 * ONE matching function, shared by DailyCompliance, /api/campaigns/attainment and
 * /api/campaigns/monthly. Matching = postKey() of src/lib/promote/published.ts,
 * the same as GET /api/report/promote?resource=published and Social Tracking's
 * `splitOurWork`. Pure except loadDeliveries().
 */
import raw from "@/lib/db-raw";
import { etDate, postKey } from "@/lib/promote/published";

export const PUBLISH_ONLY_FROM = "2026-12-01";
/** Client types whose posts Gershon publishes. Everything else is only observed. */
export const OUR_WORK_TYPES = ["CAMPAIGN", "INTERNAL"];
export const isOurWorkType = (clientType: string | null | undefined) => !!clientType && OUR_WORK_TYPES.includes(clientType);

export interface DeliveryRow {
  clientId: string | null;
  platform: string;
  postedAt: Date | string | null;
  postUrl: string | null;
  externalPostId: string | null;
}

export interface TrackedRow {
  platform: string;
  publishedDateLocal: string;
  postUrl: string | null;
  externalPostId?: string | null;
}

export interface Split<T> { ours: T[]; company: T[] }

/**
 * Splits ONE company's collected rows. `make` builds a row for a Publish delivery
 * the tracker has not collected (yet), so our count equals the number of deliveries.
 * `range` limits which deliveries are considered (ET dates, inclusive).
 */
export function splitOurWork<T extends TrackedRow>(
  clientId: string,
  rows: T[],
  deliveries: DeliveryRow[],
  make: (d: DeliveryRow, date: string) => T,
  range: { first: string; last: string },
  cutoff = PUBLISH_ONLY_FROM,
): Split<T> {
  const ours: T[] = [], company: T[] = [];
  const mine = deliveries
    .filter((d) => d.clientId === clientId && d.postedAt)
    .map((d) => ({ d, date: etDate(new Date(d.postedAt as Date | string)) }))
    .filter((x) => x.date >= cutoff && x.date >= range.first && x.date <= range.last);
  const byKey = new Map<string, number>();
  mine.forEach((x, i) => { for (const k of [postKey(x.d.externalPostId), postKey(x.d.postUrl)]) if (k) byKey.set(k, i); });
  const matched = new Set<number>();
  for (const r of rows) {
    if (r.publishedDateLocal < cutoff) { ours.push(r); continue; }
    const hit = byKey.get(postKey(r.externalPostId)) ?? byKey.get(postKey(r.postUrl));
    if (hit != null) { matched.add(hit); ours.push(r); } else company.push(r);
  }
  mine.forEach((x, i) => { if (!matched.has(i)) ours.push(make(x.d, x.date)); });
  return { ours, company };
}

/** Publish deliveries (POSTED) of these companies for the range; empty when the range ends before the cut-over. */
export async function loadDeliveries(clientIds: string[], first: string, last: string, cutoff = PUBLISH_ONLY_FROM): Promise<DeliveryRow[]> {
  if (!clientIds.length || last < cutoff) return [];
  const gte = new Date(`${first < cutoff ? cutoff : first}T00:00:00Z`); gte.setUTCDate(gte.getUTCDate() - 1);
  const lt = new Date(`${last}T00:00:00Z`); lt.setUTCDate(lt.getUTCDate() + 2);
  return (await raw.scheduledPost.findMany({
    where: { clientId: { in: clientIds }, status: "POSTED", postedAt: { gte, lt } },
    select: { clientId: true, platform: true, postedAt: true, postUrl: true, externalPostId: true },
  })) as DeliveryRow[];
}

/**
 * Applies the rule to many companies at once (monthly report, posting alert).
 * `rows` are collected posts of `clients` (each needs clientId); only CAMPAIGN/INTERNAL
 * companies are filtered, others pass through as ours. Unmatched Publish deliveries
 * become rows via `make`.
 */
export async function splitByClient<T extends TrackedRow & { clientId: string }>(
  clients: Array<{ id: string; clientType?: string | null }>,
  rows: T[],
  range: { first: string; last: string },
  make: (d: DeliveryRow, date: string, clientId: string) => T,
): Promise<{ ours: T[]; company: T[] }> {
  const gated = clients.filter((c) => isOurWorkType(c.clientType)).map((c) => c.id);
  const deliveries = await loadDeliveries(gated, range.first, range.last);
  const gatedSet = new Set(gated);
  const ours: T[] = [], company: T[] = [];
  const byClient = new Map<string, T[]>();
  for (const r of rows) {
    if (!gatedSet.has(r.clientId)) { ours.push(r); continue; }
    (byClient.get(r.clientId) ?? byClient.set(r.clientId, []).get(r.clientId)!).push(r);
  }
  for (const id of gated) {
    const s = splitOurWork(id, byClient.get(id) ?? [], deliveries, (d, date) => make(d, date, id), range);
    ours.push(...s.ours); company.push(...s.company);
  }
  return { ours, company };
}
