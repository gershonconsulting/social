/** One client's row of the Friday client pack, from its Friday data. Pure. */
import { etDate } from "../../promote/published";
import type { FPost } from "../friday/analyze";
import type { FridayData } from "../friday/data";
import type { IntelResult } from "../friday/intel";
import { dropRefs, isCourtesy, isVague } from "./kit";
import type { PackEntry, PackPost, Plan } from "./pack-email";

/** Likes + comments + shares: the number a reader can check on the post itself. */
const reactions = (p: FPost) => p.likes + p.comments + p.shares;
const toPost = (p: FPost): PackPost => ({ company: p.company, date: p.date, text: p.text.slice(0, 300), engagement: reactions(p), url: p.url });

/** The strongest post that says something; a holiday greeting only when there is nothing else. */
export function bestPost(posts: FPost[]): PackPost | null {
  const sorted = posts.filter((p) => p.text.trim()).sort((a, b) => reactions(b) - reactions(a));
  const p = sorted.find((x) => !isCourtesy(x.text)) || sorted[0];
  return p ? toPost(p) : null;
}

/** Weekdays (Mon–Fri, New York) with at least one post sent through Publish. */
export function publishWeekdays(deliveries: Array<{ postedAt: Date | string | null }>, from: string, to: string): number {
  const days = new Set<string>();
  for (const d of deliveries) {
    if (!d.postedAt) continue;
    const day = etDate(new Date(d.postedAt));
    const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (day >= from && day <= to && wd >= 1 && wd <= 5) days.add(day);
  }
  return days.size;
}

export function packEntryFrom(
  d: Pick<FridayData, "client" | "self" | "competitors" | "weekPosts">,
  o: { site: string; plan: Plan | null; lastRead: string | null; intel: IntelResult | null },
): PackEntry {
  const base = `${o.site}/api/report/friday?client=${encodeURIComponent(d.client.id)}&kind=`;
  const top = [...d.competitors].filter((c) => c.postsWeek > 0).sort((a, b) => b.postsWeek - a.postsWeek || b.interactions - a.interactions)[0];
  // Rule-based actions read the same for every client, so only the AI's are shown.
  const next = o.intel?.ai ? o.intel.intel.actions.find((a) => !isVague(a.action) && !isCourtesy(a.action)) : null;
  return {
    clientId: d.client.id,
    name: d.client.name,
    type: d.client.clientType,
    posts: d.self.postsWeek,
    postsPrev: d.self.postsPrev,
    engagement: d.self.interactions,
    engagementPrev: d.self.interactionsPrev,
    plan: d.client.clientType === "CAMPAIGN" ? o.plan : null,
    competitors: d.competitors.length,
    competitorPosts: d.competitors.reduce((n, c) => n + c.postsWeek, 0),
    lastPost: d.self.lastPostKey,
    lastRead: o.lastRead,
    best: bestPost(d.weekPosts.filter((p) => p.role === "self")),
    rival: top ? { name: top.name, posts: top.postsWeek } : null,
    rivalPost: bestPost(d.weekPosts.filter((p) => p.role === "competitor")),
    next: next ? { action: dropRefs(next.action), why: dropRefs(next.why) } : null,
    links: { company: `${base}company`, competitive: `${base}competitive`, intelligence: `${base}intelligence` },
  };
}
