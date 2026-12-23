/**
 * When was a client's watch list last READ? (v4.98.2, Juliana 2026-12-23)
 *
 * health.gershon.ai showed "no scan for 14 days" for Altavia, 5 for Urban Factory and
 * 2 for Gershon, while the collectors on the Flexidesktops were reading those pages.
 * Cause: the Social cell used the newest SocialPost.importedAt, which is set only when
 * a post is seen for the FIRST time. A page that is read every day but publishes
 * nothing new looked "not scanned". The collection-stall alert already counts real
 * reads (POST_SYNC job, not failed, at least one post seen); the matrix now does too.
 *
 * Per company: last = the newest of its own last read, its mirror source's last read
 * (client-workspace companies are copies of Gershon-workspace sources) and its newest
 * imported post. covered = one of those is within the coverage window.
 * Pure: no database import, so tests can load it.
 */
export type ImportStats = { last: Date | null; n30: number };

export function watchFreshness(
  ids: string[],
  facts: {
    lastRead: Map<string, Date>; // clientId -> newest real read
    sourceOf: Map<string, string>; // mirrored clientId -> source clientId
    imported: Map<string, ImportStats>; // clientId -> newest imported post + posts in 30 days
  },
  sinceCov: Date,
): { last: Date | null; covered: number; posts30: number } {
  let last: Date | null = null;
  let covered = 0;
  let posts30 = 0;
  for (const id of ids) {
    const src = facts.sourceOf.get(id);
    const imp = facts.imported.get(id);
    const candidates = [facts.lastRead.get(id), src ? facts.lastRead.get(src) : undefined, imp?.last ?? undefined]
      .filter((d): d is Date => d instanceof Date && !Number.isNaN(d.getTime()));
    const best = candidates.length ? new Date(Math.max(...candidates.map((d) => d.getTime()))) : null;
    if (best && (!last || best > last)) last = best;
    if (best && best >= sinceCov) covered++;
    posts30 += imp?.n30 ?? 0;
  }
  return { last, covered, posts30 };
}
