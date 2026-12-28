/**
 * A client's weekly Competitive report (v4.99.0). Written to be READ BY THE CLIENT once Gershon
 * has reviewed and forwarded it: what competitors did, what to do about it, the posts to look at.
 * Everything about our own collection (gaps, unread companies) goes in the review note on top,
 * never in the report itself. Links go to the source posts only: clients have no Social access.
 */
import { bar, block, change, clip, dayLabel, esc, figures, heading, INK, isCourtesy, isVague, LINE, MUTED, num, plural, postLink, quote, RED, TEXT, weeklyPage } from "./kit";

export type WeeklyRow = { name: string; kind: "COMPETITION" | "PARTNER"; posts: number; postsPrev: number; engagement: number; topic: string | null; unread: boolean };
export type WeeklyPost = { company: string; kind: string; platform: string; date: string; text: string; engagement: number; url: string | null };
export type WeeklyAction = {
  action: string;
  why: string;
  priority: "high" | "medium" | "low";
  howToUse?: string | null;
  draft?: string | null;
  source?: { company: string; kind: string; platform: string; date: string; text: string; url: string | null } | null;
};
export type ClientWeekly = {
  company: string;
  week: { from: string; to: string };
  own: { posts: number; postsPrev: number; engagement: number } | null;
  rows: WeeklyRow[];
  topics: Array<{ label: string; count: number }>;
  posts: WeeklyPost[];
  actions: WeeklyAction[];
  /** Intelligence's one-sentence finding, when the AI ran. */
  finding: string | null;
  /** Day (ET) the followed pages were last read, null when never or unknown. */
  lastRead: string | null;
  /** Pairs followed twice under two names: counted once. */
  twins?: Array<{ kept: string; dropped: string }>;
};

const RANK = { high: 0, medium: 1, low: 2 } as const;
const sentence = (s: string) => (/[.!?…”"]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** Courting a direct competitor: the AI still suggests it now and then. */
const FRIENDLY = /\b(collaborat\w*|partner(?:ship)?s?\b(?! up)|congratulat\w*|build(?:ing)? (?:a )?relationships?|joint (?:webinar|event|post))\b/i;

/** Boosting or contacting a competitor. On a competitor's post, the only useful action is a post of the client's own. */
const ON_THEIR_POST = /^(share|re-?post|re-?share|comment|respond|reply|engage|like|quote|congratulate|thank|reach out|connect|contact|invite|tag)\b/i;

/** At most three, one per source post, each doable next week and built on a post that says something. */
export function pickActions(actions: WeeklyAction[], max = 3): WeeklyAction[] {
  const seen = new Set<string>();
  const good = actions.filter((a) => {
    if (!a.action || isVague(a.action) || !a.source || isCourtesy(a.source.text) || isCourtesy(a.action)) return false;
    if (a.source.kind === "COMPETITION" && (ON_THEIR_POST.test(a.action.trim()) || FRIENDLY.test(`${a.action} ${a.why} ${a.draft ? "" : a.howToUse || ""}`))) return false;
    // The collector may only know the company page, so the text identifies the post, not the link.
    const key = `${a.source.company}|${a.source.text.slice(0, 80)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return good.sort((a, b) => RANK[a.priority] - RANK[b.priority]).slice(0, max);
}

/** The posts with the most reactions, one per company, without greetings. */
export function pickPosts(posts: WeeklyPost[], max = 3): WeeklyPost[] {
  const seen = new Set<string>();
  return [...posts]
    .sort((a, b) => b.engagement - a.engagement)
    .filter((p) => p.text.trim().length >= 40 && !isCourtesy(p.text) && !seen.has(p.company) && !!seen.add(p.company))
    .slice(0, max);
}

function totals(d: ClientWeekly) {
  const active = d.rows.filter((r) => r.posts > 0);
  const posts = d.rows.reduce((n, r) => n + r.posts, 0);
  return { active, posts, prev: d.rows.reduce((n, r) => n + r.postsPrev, 0), engagement: d.rows.reduce((n, r) => n + r.engagement, 0) };
}

export function weeklyHeadline(d: ClientWeekly): string {
  const { active } = totals(d);
  if (!d.rows.length) return `No competitor is being followed for ${d.company} yet`;
  if (!active.length) return "No new post from your competitors or partners this week";
  if (d.finding && !isCourtesy(d.finding) && d.finding.length >= 30 && d.finding.length <= 170) return d.finding.replace(/\.$/, "");
  const loud = [...active].sort((a, b) => b.engagement - a.engagement || b.posts - a.posts)[0];
  return loud.engagement > 0 ? `${loud.name} got the most attention this week` : `${[...active].sort((a, b) => b.posts - a.posts)[0].name} was the most active this week`;
}

/** Subject elements: the numbers that matter, without collection artefacts. */
export function weeklyHighlights(d: ClientWeekly): string[] {
  const { active, posts } = totals(d);
  if (!d.rows.length) return ["⚠ No competitor or partner tracked yet"];
  if (!active.length) return ["⚠ No competitor or partner post this week"];
  const top = [...active].sort((a, b) => b.posts - a.posts || a.name.localeCompare(b.name))[0];
  const todo = pickActions(d.actions).length;
  return [`${plural(posts, "post")} from ${active.length}/${d.rows.length} companies`, `Most active: ${top.name} (${top.posts})`, ...(todo ? [plural(todo, "action")] : [])];
}

function lead(d: ClientWeekly): string {
  const { active, posts, prev } = totals(d);
  if (!d.rows.length) return "Send us the names of three or more competitors and this report will compare them with you every Monday.";
  if (!active.length) return `We follow ${plural(d.rows.length, "company", "companies")} for ${d.company}. None of them had a new post dated this week.`;
  // Where the client stands, on the number that shows the audience cared.
  const rank = d.own?.posts ? 1 + active.filter((r) => r.engagement > d.own!.engagement).length : 0;
  const us = d.own ? ` ${d.company} published ${num(d.own.posts)}${rank ? ` and ranks ${rank} of ${active.length + 1} on reactions` : ""}.` : "";
  return `${active.length} of the ${plural(d.rows.length, "company", "companies")} we follow for ${d.company} published ${plural(posts, "post")} between them, ${change(posts, prev)}.${us}`;
}

function actionHtml(a: WeeklyAction, i: number): string {
  const s = a.source!;
  // A comment to paste wins over advice on how to use the post: it is the finished thing.
  const next = a.draft
    ? `<p style="margin:8px 0 0;padding:12px 14px;background:#f7f7f8;font-size:14px;line-height:1.55;color:${INK};"><b>Suggested comment:</b> ${esc(clip(a.draft, 320))}</p>`
    : a.howToUse
      ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.55;color:${INK};"><b>How:</b> ${esc(sentence(clip(a.howToUse, 300)))}</p>`
      : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE};"><tr>
<td width="38" valign="top" style="padding:16px 0;font-size:24px;line-height:1.1;font-weight:bold;color:${RED};">${i + 1}</td>
<td valign="top" style="padding:16px 0;"><p style="margin:0;font-size:16px;line-height:1.4;font-weight:bold;color:${INK};">${esc(a.action)}</p>
${a.why ? `<p style="margin:5px 0 0;font-size:14px;line-height:1.55;color:${TEXT};">${esc(sentence(clip(a.why, 260)))}</p>` : ""}${next}
<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:${MUTED};">Based on ${esc(s.company)}, ${esc(dayLabel(s.date))}: “${esc(clip(s.text, 130))}”<br>${postLink(s.url, s.company)}</p></td></tr></table>`;
}

function activityHtml(d: ClientWeekly): string {
  type R = { name: string; posts: number; postsPrev: number; engagement: number; topic: string | null; note: string; own: boolean };
  const list: R[] = d.rows.filter((r) => r.posts > 0).map((r) => ({ ...r, note: r.kind === "PARTNER" ? "Partner" : "", own: false }));
  if (d.own) list.push({ name: d.company, ...d.own, topic: null, note: "You", own: true });
  list.sort((a, b) => b.engagement - a.engagement || b.posts - a.posts || a.name.localeCompare(b.name));
  const shown = list.filter((r, i) => i < 10 || r.own);
  const max = Math.max(1, ...shown.map((r) => r.engagement));
  const th = (t: string, right = false, cls = "") => `<th${cls ? ` class="${cls}"` : ""} align="${right ? "right" : "left"}" style="padding:0 0 8px ${right ? 10 : 0}px;font-size:12px;font-weight:normal;color:${MUTED};">${t}</th>`;
  const td = `border-top:1px solid ${LINE};font-size:14px;line-height:1.4;`;
  const rows = shown
    .map((r) => {
      const bg = r.own ? "background:#fff3f1;" : "";
      const sub = [r.note, r.topic && r.topic !== "Other" ? `mostly ${r.topic.toLowerCase()}` : ""].filter(Boolean).join(", ");
      return `<tr><td style="padding:10px 8px 10px ${r.own ? 8 : 0}px;${td}${bg}"><b>${esc(r.name)}</b>${sub ? `<div style="font-size:12px;color:${MUTED};">${esc(sub.charAt(0).toUpperCase() + sub.slice(1))}</div>` : ""}</td>
<td align="right" style="padding:10px 0 10px 10px;${td}${bg}white-space:nowrap;"><b>${num(r.posts)}</b> <span style="color:${MUTED};font-size:12px;">was ${num(r.postsPrev)}</span></td>
<td align="right" style="padding:10px ${r.own ? 8 : 0}px 10px 10px;${td}${bg}"><b>${num(r.engagement)}</b></td>
<td class="wide" width="24%" style="padding:10px 0 10px 14px;${td}${bg}">${bar(r.engagement, max, r.own ? RED : "#52525b")}</td></tr>`;
    })
    .join("");
  const quiet = d.rows.filter((r) => r.posts === 0 && !r.unread).map((r) => r.name);
  const hidden = list.length - shown.length;
  const foot = [hidden > 0 ? `${plural(hidden, "more company", "more companies")} posted with fewer reactions.` : "", quiet.length ? `No new post from ${quiet.slice(0, 12).join(", ")}${quiet.length > 12 ? ` and ${quiet.length - 12} more` : ""}`.replace(/\.?$/, ".") : ""].filter(Boolean).join(" ");
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>${th("Company")}${th("Posts", true)}${th("Reactions", true)}${th("", false, "wide")}</tr>${rows}</table>${
    foot ? `<p style="margin:12px 0 0;font-size:13px;line-height:1.55;color:${MUTED};">${esc(foot)}</p>` : ""
  }`;
}

function postHtml(p: WeeklyPost): string {
  return `<div style="padding:14px 0;border-top:1px solid ${LINE};"><p style="margin:0;font-size:14px;line-height:1.4;color:${INK};"><b>${esc(p.company)}</b> <span style="color:${MUTED};">${esc(dayLabel(p.date))}, ${plural(p.engagement, "reaction")}</span></p>${quote(p.text, 240)}<p style="margin:0;font-size:13px;">${postLink(p.url, p.company)}</p></div>`;
}

function topicsHtml(d: ClientWeekly, total: number): string {
  const t = d.topics.filter((x) => x.label !== "Other" && x.count > 1).slice(0, 4);
  if (t.length < 2) return "";
  const max = t[0].count;
  return heading("What they talk about") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${t
    .map((x) => `<tr><td width="46%" style="padding:6px 0;font-size:14px;color:${INK};">${esc(x.label)}</td><td style="padding:6px 12px;">${bar(x.count, max, "#52525b")}</td><td width="80" align="right" style="padding:6px 0;font-size:13px;color:${MUTED};white-space:nowrap;">${x.count} of ${total}</td></tr>`)
    .join("")}</table>`;
}

/** What the reviewer must know before forwarding. Empty when nothing is wrong. */
export function reviewWarnings(d: ClientWeekly): string[] {
  const out: string[] = [];
  const unread = d.rows.filter((r) => r.unread);
  if (d.rows.length && unread.length === d.rows.length) out.push(`Do not send: none of the ${d.rows.length} companies was read this week, so this report is empty because of us, not because they were quiet.`);
  else if (unread.length) out.push(`Not read this week: ${unread.map((r) => r.name).slice(0, 8).join(", ")}${unread.length > 8 ? ` and ${unread.length - 8} more` : ""}. They are left out of the report.`);
  for (const t of d.twins || []) out.push(`${t.kept} and ${t.dropped} have exactly the same posts, so they are counted once. Remove one of them in Social.`);
  if (d.lastRead && d.lastRead < d.week.to && unread.length < d.rows.length) out.push(`The pages were last read on ${dayLabel(d.lastRead)}. Posts published after that are missing.`);
  if (d.rows.some((r) => r.posts > 0) && !pickActions(d.actions).length) out.push("No suggested action was good enough to include this week. Add one before you forward it.");
  return out;
}

export function clientWeeklyHtml(d: ClientWeekly, o: { review?: { to: string } } = {}): string {
  const { posts, active, engagement } = totals(d);
  const acts = pickActions(d.actions);
  const best = pickPosts(d.posts);
  const has = active.length > 0;
  const week = `${dayLabel(d.week.from)} – ${dayLabel(d.week.to)}`;
  const head = weeklyHeadline(d);
  const review = o.review
    ? `<b>For your review. Not sent to the client.</b> Forward it to ${esc(o.review.to)} when it is ready, and delete this box.${reviewWarnings(d).map((w) => `<br><br>${esc(w)}`).join("")}`
    : undefined;
  return weeklyPage({
    title: `${d.company} – weekly competitive report`,
    preheader: `${lead(d)}${acts[0] ? ` First: ${acts[0].action}` : ""}`,
    product: `${d.company}: weekly competitive report`,
    week,
    headline: head,
    lead: lead(d),
    review,
    rows: [
      acts.length ? block(heading(acts.length === 1 ? "Do this next week" : `${["", "", "Two", "Three"][acts.length]} things to do next week`) + acts.map(actionHtml).join("")) : "",
      has
        ? block(
            heading("Who got attention") +
              figures([
                { value: num(posts), label: "competitor and partner posts" },
                { value: num(engagement), label: "reactions to them" },
                { value: num(Math.round(engagement / Math.max(1, posts))), label: "reactions per post", note: d.own?.posts ? `${d.company}: ${num(d.own.engagement / d.own.posts)}` : undefined },
              ]) +
              `<div style="height:16px;line-height:16px;font-size:0;">&nbsp;</div>` +
              activityHtml(d),
          )
        : "",
      best.length ? block(heading("Posts worth reading", "The strongest post from each company. Greetings and staff news are left out.") + best.map(postHtml).join("")) : "",
      has ? ((t) => (t ? block(t) : ""))(topicsHtml(d, posts)) : "",
    ],
    footer: `LinkedIn and X posts published ${esc(week)}, New York time. Reactions are likes, comments and shares added together. A post can cover more than one topic.<br>Prepared by Gershon Consulting.`,
  });
}
