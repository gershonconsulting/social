// v4.80.0 — client workspace reports go out weekly, on Monday ET (Friday until v4.100.0).
const load = async (p: string) => { const m: any = await import(p); return { ...(m.default ?? {}), ...m }; };
const { isClientReportDay, etWeekday, morningRun } = await load("../src/lib/reports/ops/weekly.ts");
let pass = 0, fail = 0;
const ok = (c: unknown, m: string) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
ok(isClientReportDay(new Date("2026-11-23T11:41:00Z")), "Mon 6:41 ET, with the daily brief = report day");
ok(!isClientReportDay(new Date("2026-11-20T12:00:00Z")), "Fri = no report any more");
ok(!isClientReportDay(new Date("2026-11-24T12:00:00Z")), "Tue = no report");
ok(isClientReportDay(new Date("2026-11-24T03:00:00Z")), "Tue 03:00Z = Mon 10pm ET = still Monday");
ok(etWeekday(new Date("2026-11-21T03:00:00Z")) === "Fri", "03:00Z Saturday UTC is still Friday in New York");
ok(!isClientReportDay(new Date("2026-11-23T04:30:00Z")), "Mon 04:30Z = Sun 11:30pm ET = no report");
// v4.100.4 — the 11:41 UTC run on a Monday covers Sunday: no brief, but the client reports MUST go out (none did on 2026-12-28).
const at = (d: string) => morningRun(new Date(`${d}T11:41:00Z`));
const plan = (d: string) => { const r = at(d); return `${r.brief ? "brief" : "-"}/${r.clientReports ? "clients" : "-"}`; };
ok(plan("2026-12-28") === "-/clients", "Mon morning run = client reports, no brief for Sunday");
ok(plan("2026-12-29") === "brief/-", "Tue morning run = brief only");
ok(plan("2027-01-02") === "brief/-", "Sat morning run = brief for Friday");
ok(plan("2027-01-03") === "-/-", "Sun morning run = nothing");
ok(morningRun(new Date("2027-01-03T11:41:00Z"), { weekend: true }).brief, "?weekend=1 still sends the brief");
ok(morningRun(new Date("2027-01-03T11:41:00Z"), { force: true }).clientReports, "?force=1 sends the client reports any day");
{
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../src/app/api/report/daily/route.ts", import.meta.url), "utf8");
  ok(/morningRun\(/.test(route) && !/isWeekendReportDay/.test(route), "the morning route decides with morningRun, no separate weekend exit");
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
