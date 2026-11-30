import rawDb from "@/lib/db-raw";
import { sourceOnlyIds } from "./source-only-core";

/** Ids of COMPETITION companies kept in this workspace only to collect another client's competitors. */
export async function getSourceOnlyIds(orgId: string | null): Promise<Set<string>> {
  if (!orgId) return new Set();
  try {
    const rows = await rawDb.orgSetting.findMany({
      where: { organizationId: orgId, key: { startsWith: "competitors:" } },
      select: { key: true, value: true },
    });
    if (!rows.length) return new Set();
    const parsed = rows.map((r) => {
      let ids: string[] = [];
      try {
        const v = JSON.parse(r.value);
        if (Array.isArray(v)) ids = v.filter((x): x is string => typeof x === "string");
      } catch { /* ignore bad rows */ }
      return { ownerId: r.key.slice("competitors:".length), ids };
    });
    const owners = await rawDb.client.findMany({
      where: { id: { in: parsed.map((p) => p.ownerId) }, organizationId: orgId },
      select: { id: true, clientType: true },
    });
    const typeOf = new Map(owners.map((o) => [o.id, o.clientType as string | null]));
    return sourceOnlyIds(
      parsed.filter((p) => typeOf.has(p.ownerId)).map((p) => ({ ownerType: typeOf.get(p.ownerId) ?? null, competitorIds: p.ids })),
    );
  } catch (e) {
    console.warn("getSourceOnlyIds failed, showing everything:", e instanceof Error ? e.message : e);
    return new Set();
  }
}

export function hideSourceOnly<T extends { id: string; clientType?: unknown }>(rows: T[], hidden: Set<string>): T[] {
  if (!hidden.size) return rows;
  return rows.filter((r) => !(String(r.clientType ?? "").toUpperCase() === "COMPETITION" && hidden.has(r.id)));
}
