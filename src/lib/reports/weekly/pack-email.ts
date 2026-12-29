/**
 * The weekly client pack (v4.99.0, sent on Mondays since v4.100.0): every client's week in one e-mail, for Gershon.
 * It answers, in this order: how did the week go, which clients need someone now,
 * how does each client compare, and what is the next thing to do for each of them.
 */
import { isMutedUnit, mutedNames } from "../../alerts/collection-stall-core";
import { block, change, clip, dayLabel, esc, figures, heading, INK, isCourtesy, isVague, LINE, link, MUTED, num, plural, postLink, TEXT, weeklyPage } from "./kit";

export type PackPost = { company: string; date: string; text: string; engagement: number; url: string | null };
export type Plan = {
  /** Weekdays (Mon–Fri) with a post sent through Publish. */
  days: number;
  /** Days planned that week (the client's posting objective, 5 at most). */
  target: number;
  /** Scheduled posts that never went out, and the last reason. */
  missed: number;
  error: string | null;
};
export type PackEntry = {
  clientId: string;
  name: string;
  type: string;
  posts: number;
  postsPrev: number;
  /** Likes + comments + shares. */
  engagement: number;
  engagementPrev: number;
  /** Campaign clients: how our publishing went. Null for the others. */
  plan: Plan | null;
  competitors: number;
  competitorPosts: number;
  /** Day of the last post we know of, null when none was ever collected. */
  lastPost: string | null;
  /** Day (ET) the client's pages were last read, null when never. */
  lastRead: string | null;
  best: PackPost | null;
  /** The competitor that posted the most. */
  rival: { name: string; posts: number } | null;
  /** The competitor post with the most reactions. */
  rivalPost: PackPost | null;
  /** The next step for this client, from Intelligence. */
  next: { action: string; why: string } | null;
  links: { company: string; competitive: string; intelligence: string };
};

type Grade = "A" | "B" | "C" | "D" | "F";
export type Status = { grade: Grade | null; attention: string | null; weight: number };

const isCampaign = (e: PackEntry) => e.type === "CAMPAIGN";

/**
 * How well we kept to a campaign client's own weekly target (Social's posting objective, 5 a week
 * for most): every planned day = A, 80% = B, 60% = C, less = D, none = F. Only posts sent through
 * Publish count (Olivier, 2026-12-01): what the company posts by itself is not our work.
 * A page nobody read this week is said to be unread, never quiet: the miss may be ours.
 */
export function gradeOf(plan: Plan): Grade {
  if (!plan.days) return "F";
  const kept = plan.days / plan.target;
  return kept >= 1 ? "A" : kept >= 0.8 ? "B" : kept >= 0.6 ? "C" : "D";
}

export const wasRead = (e: PackEntry, weekFrom: string) => e.posts > 0 || (!!e.lastRead && e.lastRead >= weekFrom);

export function statusOf(e: PackEntry, weekFrom: string): Status {
  const read = wasRead(e, weekFrom);
  const unread = e.lastRead ? `Their pages were last read on ${dayLabel(e.lastRead)}` : "Their pages were never read";
  const plan = isCampaign(e) ? e.plan : null;
  const grade = plan ? gradeOf(plan) : null;
  const failed = plan?.missed ? ` ${plural(plan.missed, "scheduled post")} did not go out${plan.error ? `: ${plan.error.replace(/\.$/, "")}` : ""}.` : "";
  const flag = (attention: string | null, weight: number): Status => ({ grade, attention, weight });
  if (grade === "F") {
    if (!read) return flag(`Nothing went out through Publish.${failed} ${unread}.`, 100);
    return flag((e.posts ? `Nothing went out through Publish. The company posted ${num(e.posts)} by itself.` : `Nothing published this week.${e.lastPost ? ` Last post: ${dayLabel(e.lastPost)}.` : ""}`) + failed, 100);
  }
  if (!read) return flag(`${unread}, so posts and reactions are missing here. Check the collector.${failed}`, 90);
  if (plan && grade === "D") return flag(`We published on ${plan.days} of ${plural(plan.target, "planned day")}.${failed}`, 80);
  if (failed) return flag(failed.trim(), 75);
  if (plan && plan.days >= 2 && !e.posts) return flag(`Publish sent posts on ${plan.days} days, but none was found on their pages. Check that they are really online.`, 72);
  if (isCampaign(e) && e.postsPrev >= 3 && e.posts <= e.postsPrev / 2) return flag(`Down to ${plural(e.posts, "post")} from ${e.postsPrev} last week.`, 70);
  if (isCampaign(e) && e.posts >= 3 && e.engagement === 0) return flag(`${plural(e.posts, "post")} and not one reaction. Check the page and the content.`, 60);
  return flag(null, 0);
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** A second, empty record of a client that is already in the list (same name, never a post). */
export function splitDuplicates(entries: PackEntry[]): { entries: PackEntry[]; duplicates: string[] } {
  const isShell = (e: PackEntry) => !e.posts && !e.postsPrev && !e.lastPost && !e.competitors;
  const dup = (e: PackEntry) => isShell(e) && entries.some((o) => o.clientId !== e.clientId && fold(o.name) === fold(e.name) && !isShell(o));
  return { entries: entries.filter((e) => !dup(e)), duplicates: entries.filter(dup).map((e) => e.name.trim()) };
}

export function prepare(all: PackEntry[], weekFrom: string) {
  // A client whose contract ended is not graded or chased (same list as the stall alert).
  const over = (e: PackEntry) => isMutedUnit({ client: e.name, workspace: "" }, mutedNames());
  const ended = all.filter(over).map((e) => e.name.trim());
  const { entries, duplicates } = splitDuplicates(all.filter((e) => !over(e)));
  const rows = entries.map((e) => ({ e, s: statusOf(e, weekFrom) }));
  const attention = rows.filter((r) => r.s.attention).sort((a, b) => b.s.weight - a.s.weight || Number(isCampaign(b.e)) - Number(isCampaign(a.e)) || a.e.name.localeCompare(b.e.name));
  const posted = entries.filter((e) => e.posts > 0).length;
  return { rows, attention, duplicates, ended, posted, total: entries.length };
}

/** Subject elements after "Weekly client pack". */
export function packHighlights(all: PackEntry[], week: { from: string; label: string }): string[] {
  const p = prepare(all, week.from);
  return [...(p.attention.length ? [`⚠ ${p.attention.length} to look at`] : []), `${p.posted} of ${p.total} clients posted`, `Week of ${week.label}`];
}

const GRADE_COLOR: Record<string, string> = { A: "#047857", B: "#047857", C: "#b45309", D: "#b45309", F: "#b91c1c" };
const gradeHtml = (s: Status) => `<b style="font-size:${s.grade ? 18 : 13}px;color:${s.grade ? GRADE_COLOR[s.grade] : MUTED};white-space:nowrap;">${s.grade || "–"}</b>`;

function tableHtml(rows: Array<{ e: PackEntry; s: Status }>, graded: boolean, weekFrom: string): string {
  const th = (t: string, right = false, cls = "") => `<th${cls ? ` class="${cls}"` : ""} align="${right ? "right" : "left"}" style="padding:0 0 8px ${right ? 10 : 0}px;font-size:12px;font-weight:normal;color:${MUTED};">${t}</th>`;
  const td = (extra = "") => `style="padding:10px 0;border-top:1px solid ${LINE};font-size:14px;line-height:1.4;${extra}"`;
  const body = rows
    .map(({ e, s }) => {
      const nodata = !wasRead(e, weekFrom);
      return `<tr>${graded ? `<td width="64" ${td()}>${gradeHtml(s)}${e.plan ? `<div style="font-size:12px;color:${MUTED};">${e.plan.days} of ${e.plan.target}</div>` : ""}</td>` : ""}<td ${td()}><b>${esc(e.name.trim())}</b></td>
<td align="right" ${td("padding-left:10px;white-space:nowrap;")}>${nodata ? `<span style="color:${MUTED};">Not read</span>` : `<b>${num(e.posts)}</b> <span style="font-size:12px;color:${MUTED};">was ${num(e.postsPrev)}</span>`}</td>
<td align="right" ${td("padding-left:10px;")}>${nodata ? "–" : num(e.engagement)}</td>
<td class="wide" ${td("padding-left:18px;font-size:13px;color:" + TEXT + ";")}>${!e.competitors ? "None followed" : e.rival ? `${esc(clip(e.rival.name, 30))} (${e.rival.posts})` : "No post seen"}</td></tr>`;
    })
    .join("");
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>${graded ? th("Grade") : ""}${th("Client")}${th("Posts", true)}${th("Reactions", true)}<th class="wide" align="left" style="padding:0 0 8px 18px;font-size:12px;font-weight:normal;color:${MUTED};">Busiest competitor</th></tr>${body}</table>`;
}

function clientHtml(e: PackEntry): string {
  const line = (label: string, html: string) => `<p style="margin:7px 0 0;font-size:14px;line-height:1.55;color:${TEXT};"><b style="color:${INK};">${label}</b> ${html}</p>`;
  const said = (p: PackPost, who: string) => `“${esc(clip(p.text, 150))}” <span style="color:${MUTED};">${esc(dayLabel(p.date))}, ${plural(p.engagement, "reaction")}.</span> ${postLink(p.url, who)}`;
  const rival = e.rivalPost && !isCourtesy(e.rivalPost.text) ? e.rivalPost : null;
  const next = e.next && !isVague(e.next.action) && !isCourtesy(e.next.action) ? e.next : null;
  const reports = `${link(e.links.company, "Company")} &nbsp; ${link(e.links.competitive, "Competitive")} &nbsp; ${link(e.links.intelligence, "Intelligence")}`;
  return `<div style="padding:18px 0;border-top:1px solid ${LINE};">
<p style="margin:0;font-size:17px;line-height:1.35;font-weight:bold;color:${INK};">${esc(e.name.trim())}</p>
${next ? line("Next:", `${esc(clip(next.action, 200))}${next.why ? ` <span style="color:${MUTED};">${esc(clip(next.why, 140))}</span>` : ""}`) : ""}
${e.best ? line("Best post:", said(e.best, e.name.trim())) : ""}
${rival ? line(`${esc(rival.company)}:`, said(rival, rival.company)) : ""}
<p style="margin:9px 0 0;font-size:13px;color:${MUTED};">Full reports: ${reports}</p></div>`;
}

export function fridayPackHtml(o: { week: { from: string; to: string; label: string }; entries: PackEntry[]; site: string }): string {
  const p = prepare(o.entries, o.week.from);
  const list = p.rows.map((r) => r.e);
  const sum = (f: (e: PackEntry) => number) => list.reduce((n, e) => n + f(e), 0);
  const [posts, prev, eng, engPrev] = [sum((e) => e.posts), sum((e) => e.postsPrev), sum((e) => e.engagement), sum((e) => e.engagementPrev)];
  const order = { F: 0, D: 1, C: 2, B: 3, A: 4 } as const;
  const byGrade = (a: { e: PackEntry; s: Status }, b: { e: PackEntry; s: Status }) => (b.s.grade ? order[b.s.grade] : -1) - (a.s.grade ? order[a.s.grade] : -1) || b.e.engagement - a.e.engagement || a.e.name.localeCompare(b.e.name);
  const campaigns = p.rows.filter((r) => isCampaign(r.e)).sort(byGrade);
  const others = p.rows.filter((r) => !isCampaign(r.e)).sort((a, b) => b.e.posts - a.e.posts || a.e.name.localeCompare(b.e.name));
  const onPlan = campaigns.filter((r) => r.s.grade === "A" || r.s.grade === "B").length;
  const star = [...list].sort((a, b) => b.engagement - a.engagement)[0];
  const detail = [...campaigns, ...others].map((r) => r.e).filter((e) => e.posts > 0 || (e.next && e.competitorPosts > 0));
  const headline = !campaigns.length
    ? `${p.posted} of ${p.total} clients posted this week`
    : onPlan === campaigns.length
      ? `All ${campaigns.length} campaigns kept to their posting plan`
      : `${onPlan ? onPlan : "None"} of ${campaigns.length} campaigns kept to ${onPlan ? "the" : "their"} posting plan`;
  const lead = `${p.posted} of ${p.total} clients published ${plural(posts, "post")}, ${change(posts, prev)}.${star && star.engagement > 0 ? ` ${star.name.trim()} got the most reactions (${num(star.engagement)}).` : ""}`;
  const left = [...(p.ended.length ? [`${p.ended.join(", ")} (contract ended)`] : []), ...(p.duplicates.length ? [`an empty second record for ${p.duplicates.join(", ")}`] : [])];
  return weeklyPage({
    title: `Weekly client pack – ${o.week.label}`,
    preheader: p.attention.length ? `Look at ${p.attention.slice(0, 3).map((r) => r.e.name.trim()).join(", ")} first. ${lead}` : lead,
    product: "Weekly client pack",
    week: o.week.label,
    headline,
    lead,
    rows: [
      block(
        figures([
          { value: `${p.posted}/${p.total}`, label: "clients posted" },
          { value: num(posts), label: "posts", note: change(posts, prev) },
          { value: num(eng), label: "reactions", note: change(eng, engPrev) },
        ]),
      ),
      p.attention.length
        ? block(
            heading("Look at these first") +
              p.attention
                .map(({ e, s }) => `<div style="padding:11px 0;border-top:1px solid ${LINE};font-size:14px;line-height:1.55;color:${TEXT};"><b style="color:${INK};font-size:15px;">${esc(e.name.trim())}</b><br>${esc(s.attention)} ${link(`${o.site}/clients/${e.clientId}`, "Open in Social")}</div>`)
                .join(""),
          )
        : "",
      campaigns.length ? block(heading("Campaigns, graded", "The grade is the number of planned days on which a post went out through Publish. A is every day, F is none. The post count also includes what the company published by itself.") + tableHtml(campaigns, true, o.week.from)) : "",
      others.length ? block(heading("Other clients", "We do not publish for them, so they are not graded.") + tableHtml(others, false, o.week.from)) : "",
      detail.length ? block(heading("Client by client", "The next step, their best post, and the competitor post that did best.") + detail.map(clientHtml).join("")) : "",
      left.length ? block(`<p style="margin:0;font-size:13px;line-height:1.55;color:${MUTED};">${esc(`Left out: ${left.join("; ")}. Archive them in Social to clean up the list.`)}</p>`) : "",
    ],
    footer: `For Gershon only. Nothing in this e-mail was sent to a client. LinkedIn and X posts published ${esc(o.week.label)}, New York time. Reactions are likes, comments and shares added together. The full reports need a Social sign-in.`,
  });
}
