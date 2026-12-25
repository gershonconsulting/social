// v4.80.0 — client workspace reports go out weekly, on Monday ET (Friday until v4.100.0).
const load = async (p: string) => { const m: any = await import(p); return { ...(m.default ?? {}), ...m }; };
const { isClientReportDay, etWeekday } = await load("../src/lib/reports/ops/weekly.ts");
let pass = 0, fail = 0;
const ok = (c: unknown, m: string) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
ok(isClientReportDay(new Date("2026-11-23T11:41:00Z")), "Mon 6:41 ET, with the daily brief = report day");
ok(!isClientReportDay(new Date("2026-11-20T12:00:00Z")), "Fri = no report any more");
ok(!isClientReportDay(new Date("2026-11-24T12:00:00Z")), "Tue = no report");
ok(isClientReportDay(new Date("2026-11-24T03:00:00Z")), "Tue 03:00Z = Mon 10pm ET = still Monday");
ok(etWeekday(new Date("2026-11-21T03:00:00Z")) === "Fri", "03:00Z Saturday UTC is still Friday in New York");
ok(!isClientReportDay(new Date("2026-11-23T04:30:00Z")), "Mon 04:30Z = Sun 11:30pm ET = no report");
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
