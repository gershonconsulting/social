/**
 * Newest REAL read of each company's pages (same rule as the stall alert and the matrix):
 * a POST_SYNC job that did not fail and saw at least one post. A client workspace's
 * companies are often copies of Gershon-workspace sources, so the source's read counts too.
 * Raw client: the mirror source belongs to another workspace.
 */
import rawDb from "@/lib/db-raw";
import { SyncJobType, SyncStatus } from "@prisma/client";

export async function lastReads(ids: string[]): Promise<Map<string, Date>> {
  const out = new Map<string, Date>();
  if (!ids.length) return out;
  const mirrors = await rawDb.orgSetting.findMany({ where: { key: { in: ids.map((id) => `mirror:${id}`) } }, select: { key: true, value: true } });
  const sourceOf = new Map(mirrors.filter((m) => m.value).map((m) => [m.key.slice("mirror:".length), m.value]));
  const rows = await rawDb.syncJob.groupBy({
    by: ["clientId"],
    where: { jobType: SyncJobType.POST_SYNC, clientId: { in: Array.from(new Set([...ids, ...sourceOf.values()])) }, status: { not: SyncStatus.FAILED }, itemsProcessed: { gt: 0 } },
    _max: { startedAt: true },
  });
  const read = new Map(rows.filter((r) => r.clientId && r._max.startedAt).map((r) => [r.clientId as string, new Date(r._max.startedAt as Date)]));
  for (const id of ids) {
    const src = sourceOf.get(id);
    const dates = [read.get(id), src ? read.get(src) : undefined].filter((d): d is Date => !!d);
    if (dates.length) out.set(id, new Date(Math.max(...dates.map((d) => d.getTime()))));
  }
  return out;
}
