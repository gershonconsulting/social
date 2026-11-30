/**
 * Which COMPETITION companies are "collection sources only" in a workspace.
 *
 * Olivier 2026-11-30: "This is Gershon Consulting account! Only Gershon
 * Consulting competitors should be here." Since v4.86.0 every client's
 * competitors (WALLIX, VALOS, Meteor, …) are created in Gershon's workspace so
 * Gershon's Chrome extension collects them, then mirrored into the client's own
 * workspace. Those rows must keep being collected, but they are not Gershon's
 * competitors and must not appear in Gershon's company lists.
 *
 * Rule: a company is source-only when it is linked (Competitor Watch) as a
 * competitor of at least one NON-internal company and of no INTERNAL company.
 * Unlinked competitors and competitors of the workspace's own (INTERNAL)
 * companies stay visible.
 */
export interface CompetitorLink {
  ownerType: string | null;
  competitorIds: string[];
}

export function sourceOnlyIds(links: CompetitorLink[]): Set<string> {
  const ofOwn = new Set<string>();
  const ofOthers = new Set<string>();
  for (const l of links) {
    const target = (l.ownerType ?? "").toUpperCase() === "INTERNAL" ? ofOwn : ofOthers;
    for (const id of l.competitorIds) target.add(id);
  }
  for (const id of ofOwn) ofOthers.delete(id);
  return ofOthers;
}
