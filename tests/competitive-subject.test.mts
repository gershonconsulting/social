// Pure unit test, no DB: npx tsx tests/competitive-subject.test.mts
// Olivier 2026-12-01: "Social by Gershon.ai — Meteor Biotech — Amos Lee — Competitive report — Major Highlights — date"
import assert from "node:assert/strict";
import * as M from "../src/lib/reports/ops/competitive-subject";
const { competitiveSubjectLine, majorHighlights, subjectDate, pickWorkspaceCompany } = ((M as any).competitiveSubjectLine ? M : (M as any).default) as typeof M;

const base = {
  dayKey: "2026-12-04",
  level: "ok" as const,
  companies: { competitors: 9, partners: 2 },
  week: { published: 14, topics: [{ label: "Other", count: 9 }, { label: "Events", count: 5 }] },
  weekly: [{ total: 20 }, { total: 10 }],
  rows: [
    { name: "Vizgen", collectedWeek: 6, publishedWeek: 6, collectedPrevWeek: 3 },
    { name: "10x Genomics", collectedWeek: 8, publishedWeek: 8, collectedPrevWeek: 4 },
    { name: "Leica", collectedWeek: 0, publishedWeek: 0, collectedPrevWeek: 0 },
  ],
  silent: [{ name: "Leica", collectedWeek: 0, publishedWeek: 0, collectedPrevWeek: 0 }],
};

assert.equal(subjectDate("2026-12-04"), "Dec 4, 2026");
assert.deepEqual(majorHighlights(base), [
  "14 posts from 2/11 competitors & partners",
  "Most active: 10x Genomics (8)",
  "Top topic: Events",
  "Up 100% on last week",
  "1 company silent 2 weeks",
]);
assert.equal(
  competitiveSubjectLine(base, "Meteor Biotech", "Amos Lee"),
  "Social by Gershon.AI - Meteor Biotech - Competitive report - 14 posts from 2/11 competitors & partners · Most active: 10x Genomics (8) · Top topic: Events · Amos Lee · Dec 4, 2026",
);
// No person (Gershon's own workspace) → that part is dropped, not left empty.
assert.ok(competitiveSubjectLine(base, "Gershon Consulting").startsWith("Social by Gershon.AI - Gershon Consulting - Competitive report - "));
// Nothing posted → problem flagged with ⚠.
const empty = { ...base, level: "critical" as const, week: { published: 0, topics: [] }, rows: base.rows.map((r) => ({ ...r, publishedWeek: 0 })), weekly: [{ total: 0 }, { total: 0 }] };
assert.ok(competitiveSubjectLine(empty, "Meteor Biotech", "Amos Lee").includes("Competitive report - ⚠ No competitor or partner post this week"));
// v4.94.1: CLIENT is the company, the person stays in the elements once.
const cos = [
  { id: "a", name: "Enzymicals AG", clientType: "CLIENT" },
  { id: "b", name: "Rival Inc", clientType: "COMPETITION" },
];
assert.equal(pickWorkspaceCompany(cos, ["competitors:a"], "Dr. David Liese"), "Enzymicals AG");
assert.equal(pickWorkspaceCompany([{ id: "b", name: "Rival Inc", clientType: "COMPETITION" }], [], "Jane Unknown"), "Jane Unknown");
assert.equal(pickWorkspaceCompany([{ id: "x", name: "A", clientType: "CLIENT" }, { id: "y", name: "B", clientType: "COMPANY" }], ["competitors:y"], "w"), "B");
const s1 = competitiveSubjectLine(base, "Enzymicals AG", "Dr. David Liese");
assert.ok(s1.startsWith("Social by Gershon.AI - Enzymicals AG - Competitive report - ") && s1.includes(" · Dr. David Liese · Dec 4, 2026"));
// Same name as client and person → shown once.
const s2 = competitiveSubjectLine(base, "Dr. David Liese", "Dr. David Liese");
assert.equal(s2.split("Dr. David Liese").length - 1, 1);
// v4.97.3 regression (2026-12-12): company mirrored as non-CLIENT type or archived must still win over the person-named workspace.
const cases: Array<[string, string, string, string]> = [
  ["Thierry Zeitoun", "Urban Factory", "INTERNAL", "ACTIVE"],
  ["Amos Lee", "Meteor Biotech", "PROSPECT", "ACTIVE"],
  ["Dr. David Liese", "Enzymicals AG", "CLIENT", "ARCHIVED"],
  ["Vincent Puard", "MAbSilico", "PARTNER", "ACTIVE"],
];
for (const [person, company, clientType, status] of cases) {
  const picked = pickWorkspaceCompany([{ id: "c1", name: company, clientType, status }, { id: "r1", name: "Rival", clientType: "COMPETITION", status: "ACTIVE" }], ["competitors:c1"], person);
  assert.equal(picked, company);
  const s = competitiveSubjectLine(base, picked, person);
  assert.ok(s.startsWith(`Social by Gershon.AI - ${company} - Competitive report - `) && s.includes(` · ${person} · Dec 4, 2026`), s);
}
// v4.100.1 regression (2026-12-25): workspaces named after the contact, with no company row or a person-named one.
for (const [person, company] of [["Steven Renata", "Kiwa Digital"], ["Alexandre Rouleau", "Altavia"], ["Dr. David Liese", "Enzymicals AG"]]) {
  assert.equal(pickWorkspaceCompany([], [], person), company);
  assert.equal(pickWorkspaceCompany([{ id: "p", name: person, clientType: "CLIENT" }], [], person), company);
}
// A real company keeps its own spelling; an unknown name is left alone.
for (const name of ["VALOS", "Flying Secoya | LinkedIn", "PhiTech", "Jane Unknown"]) assert.equal(pickWorkspaceCompany([{ id: "c", name, clientType: "CLIENT" }], [], "x"), name);
// Ended clients get no weekly report: the sender filters with the shared ended list.
const { readFileSync } = await import("node:fs");
const ops = readFileSync(new URL("../src/lib/reports/ops/index.ts", import.meta.url), "utf8");
assert.match(ops, /competitiveWorkspaces[\s\S]*isMutedUnit\(\{ client: companyNameFor/);
console.log("ok: competitive subject 23/23");
