/** A client workspace's Competitive report + Intelligence, as the weekly e-mail's data. Pure. */
import type { CompetitiveReport } from "../ops/competitive";
import type { Intel } from "../ops/intelligence";
import type { ClientWeekly, WeeklyAction } from "./client-email";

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
  const engage = (intel?.engage || []).filter((e) => e.source?.kind === "PARTNER");
  const draftOf = new Map(engage.map((e) => [postKey(e.source!), e.how]));
  const actions: WeeklyAction[] = (intel?.actions || []).map((a) => ({
    action: a.action,
    why: a.why,
    priority: a.priority,
    howToUse: a.howToUse || null,
    // The ready comment belongs to the action that asks for one on the same post.
    draft: o.ai && a.source && /^(comment|reply|respond)\b/i.test(a.action) ? draftOf.get(postKey(a.source)) || null : null,
    source: a.source || null,
  }));
  for (const e of engage) actions.push({ action: `Comment on ${e.company}'s post`, why: "", priority: "medium", howToUse: o.ai ? null : e.how, draft: o.ai ? e.how : null, source: e.source });
  const read = r.rows.map((c) => o.reads.get(c.id)).filter((d): d is string => !!d).sort();
  return {
    company: o.company,
    week: o.week,
    own: o.own,
    rows: r.rows.map((c) => ({
      name: c.name,
      kind: c.kind,
      posts: c.publishedWeek,
      postsPrev: c.publishedPrevWeek,
      engagement: c.engagementWeek,
      topic: c.mainTopic,
      unread: c.publishedWeek === 0 && (o.reads.get(c.id) || "") < o.week.from,
    })),
    topics: r.week.topics,
    posts: r.week.ranked,
    actions,
    finding: o.ai ? intel?.headline || null : null,
    lastRead: read.at(-1) || null,
  };
}
