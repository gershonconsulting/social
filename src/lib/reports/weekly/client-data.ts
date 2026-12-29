/** A client workspace's Competitive report + Intelligence, as the weekly e-mail's data. Pure. */
import type { CompetitiveReport } from "../ops/competitive";
import type { Intel } from "../ops/intelligence";
import type { ClientWeekly, WeeklyAction } from "./client-email";
import { dropRefs } from "./kit";

const postKey = (s: { company: string; text: string }) => `${s.company}|${s.text.slice(0, 80)}`;

export function clientWeeklyFrom(o: {
  company: string;
  report: CompetitiveReport;
  week: { from: string; to: string };
  intel: Intel | null;
  /** False when the rule-based stand-in wrote the actions. */
  ai: boolean;
  own: ClientWeekly["own"];
  /** Company id → day (ET) its pages were last read. */
  reads: Map<string, string>;
}): ClientWeekly {
  const { report: r, intel } = o;
  // A company followed twice under two names would count every post twice.
  const byId = new Map(r.rows.map((c) => [c.id, c]));
  const twins = r.rows.filter((c) => c.sameAs && byId.has(c.sameAs)).map((c) => ({ row: c, kept: byId.get(c.sameAs!)!.name.trim(), dropped: c.name.trim() }));
  const rows = r.rows.filter((c) => !twins.some((t) => t.row === c));
  const nameOf = (n: string) => twins.find((t) => t.dropped === n.trim())?.kept || n.trim();
  const topics = r.week.topics
    .map((t) => ({ label: t.label, count: t.count - twins.reduce((n, x) => n + (x.row.topicCounts?.[t.label] || 0), 0) }))
    .sort((a, b) => b.count - a.count);
  const engage = (intel?.engage || []).filter((e) => e.source?.kind === "PARTNER");
  const draftOf = new Map(engage.map((e) => [postKey(e.source!), e.how]));
  const actions: WeeklyAction[] = (intel?.actions || []).map((a) => ({
    action: dropRefs(a.action),
    why: dropRefs(a.why),
    priority: a.priority,
    howToUse: a.howToUse || null,
    // The ready comment belongs to the action that asks for one on the same post.
    draft: o.ai && a.source && /^(comment|reply|respond)\b/i.test(a.action) ? draftOf.get(postKey(a.source)) || null : null,
    source: a.source ? { ...a.source, company: nameOf(a.source.company) } : null,
  }));
  for (const e of engage) actions.push({ action: `Comment on ${nameOf(e.company)}'s post`, why: "", priority: "medium", howToUse: o.ai ? null : e.how, draft: o.ai ? e.how : null, source: e.source ? { ...e.source, company: nameOf(e.source.company) } : null });
  const read = rows.map((c) => o.reads.get(c.id)).filter((d): d is string => !!d).sort();
  return {
    company: o.company,
    week: o.week,
    own: o.own,
    rows: rows.map((c) => ({
      name: c.name.trim(),
      kind: c.kind,
      posts: c.publishedWeek,
      postsPrev: c.publishedPrevWeek,
      engagement: c.engagementWeek,
      topic: c.mainTopic,
      unread: c.publishedWeek === 0 && (o.reads.get(c.id) || "") < o.week.from,
    })),
    topics,
    posts: r.week.ranked.filter((p) => !twins.some((t) => t.dropped === p.company.trim())).map((p) => ({ ...p, company: p.company.trim() })),
    actions,
    finding: o.ai ? intel?.headline || null : null,
    lastRead: read.at(-1) || null,
    twins: twins.map(({ kept, dropped }) => ({ kept, dropped })),
  };
}
