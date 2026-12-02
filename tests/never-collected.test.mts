// v4.93.3/v4.93.4: a company whose page was never read must not be called "Silent / Has never posted".
import * as vmod from "../src/lib/verdict";
const v: any = (vmod as any).judge ? vmod : (vmod as any).default;
const { judge, neverCollected, NEVER } = v;
let fail = 0;
const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) { console.error("FAIL", m, a, "!=", b); fail++; } else console.log("ok", m); };
const base = { active: true, networks: ["LINKEDIN"], brokenNetworks: [] as string[] };
eq(neverCollected([{ lastSyncAt: null }]), true, "no sync = never collected");
eq(neverCollected([{ lastSyncAt: null }, { lastSyncAt: "2026-12-01T00:00:00Z" }]), false, "one sync = collected");
eq(neverCollected([]), false, "no links = not this case (setup)");
eq(judge({ ...base, daysSince: NEVER, neverCollected: true }).verdict, "collection", "never read -> Not collected");
eq(judge({ ...base, daysSince: NEVER, neverCollected: false }).verdict, "collection", "v4.93.4 read but no post ever saved -> Not collected");
eq(judge({ ...base, daysSince: NEVER }).verdict, "collection", "flag absent, no post ever -> Not collected");
eq(judge({ ...base, daysSince: 45 }).verdict, "silent", "posts known, 45 days quiet -> Silent");
eq(judge({ ...base, daysSince: 3, neverCollected: true }).verdict, "ok", "has posts -> On track");
if (fail) process.exit(1);
