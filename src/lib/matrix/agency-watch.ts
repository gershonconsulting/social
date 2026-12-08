/**
 * Companies Social watches for GERSHON ITSELF (client 1 in the Client Platform Matrix).
 * Olivier, 2026-12-07: "Social is working for me" — but the matrix said "0 companies watched".
 *
 * Client companies are graded on the competitors linked to them (OrgSetting competitors:<id>) and on
 * their own workspace. Gershon's own company lives in the primary workspace, where its competitors
 * were never linked to it (STATUS v4.86 note), so it always counted 0. For the agency row, the
 * companies watched are:
 *   - the competitors linked to any of Gershon's INTERNAL companies,
 *   - Gershon's other INTERNAL companies (its brands), except the row's own company,
 *   - COMPETITION companies of the primary workspace that are NOT linked to any client company
 *     (the ones linked to a client are that client's watch list, not Gershon's).
 * Archived companies never count. Pure function: the route does the queries.
 */
export type WsCompany = { id: string; clientType: string; archived?: boolean };

export function agencyWatchedIds(
  companies: WsCompany[],
  links: Map<string, string[]>,
  ownCompanyIds: string[] = [],
): string[] {
  const live = companies.filter((c) => !c.archived);
  const byId = new Map(live.map((c) => [c.id, c]));
  const internal = live.filter((c) => c.clientType === "INTERNAL").map((c) => c.id);
  const own = new Set(ownCompanyIds);
  const ids = new Set<string>();
  // Competitors linked to any client (non-INTERNAL) company belong to that client.
  const linkedToClients = new Set<string>();
  for (const [ownerId, list] of links) {
    const owner = byId.get(ownerId);
    if (owner && owner.clientType !== "INTERNAL") list.forEach((x) => linkedToClients.add(x));
  }
  for (const id of internal) {
    if (!own.has(id)) ids.add(id);
    for (const x of links.get(id) || []) if (byId.has(x)) ids.add(x);
  }
  for (const c of live) if (c.clientType === "COMPETITION" && !linkedToClients.has(c.id)) ids.add(c.id);
  for (const id of own) ids.delete(id);
  return Array.from(ids);
}
