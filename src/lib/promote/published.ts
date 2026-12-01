/**
 * Posts that Gershon actually published through Publish, per ET day.
 *
 * Olivier, 2026-12-01: "Valos — we are collecting all posts, not just the posts
 * we created. We should only use Publish from December on." The Promote numbers
 * of client.gershon.ai must count what WE put out (ScheduledPost POSTED), not
 * every post the tracker collected from the company page.
 *
 * Pure — no DB. The route hands in delivery rows (one per network) and the
 * collected SocialPost rows of the same client to borrow engagement from.
 */

export interface DeliveryRow {
  platform: string
  postedAt: Date | string | null
  postUrl: string | null
  externalPostId: string | null
  text: string | null
}

export interface CollectedRow {
  platform: string
  externalPostId: string
  postUrl: string | null
  likeCount: number
  commentCount: number
  shareCount: number
}

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
export const etDate = (d: Date): string => fmt.format(d)

/** LinkedIn activity id / X status id out of a URL or id, so a delivery finds its collected post. */
export function postKey(s: string | null | undefined): string {
  if (!s) return ""
  const v = String(s)
  const li = v.match(/(?:activity|share|ugcPost)[:-](\d{10,})/i)
  if (li) return `li:${li[1]}`
  const x = v.match(/status(?:es)?\/(\d{5,})/i)
  if (x) return `x:${x[1]}`
  if (/^\d{10,}$/.test(v)) return `id:${v}`
  return v.toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "")
}

export function summarizePublished(deliveries: DeliveryRow[], collected: CollectedRow[], from: string, to: string) {
  const byKey = new Map<string, CollectedRow>()
  for (const c of collected) {
    for (const k of [postKey(c.externalPostId), postKey(c.postUrl)]) if (k) byKey.set(k, c)
  }
  const days = new Map<string, { total: number; byPlatform: Record<string, number> }>()
  const byPlatform: Record<string, number> = {}
  let likes = 0, comments = 0, shares = 0
  const items: Array<{ date: string; platform: string; postUrl: string; snippet: string; likes: number; comments: number; shares: number; engagement: number }> = []
  for (const d of deliveries) {
    if (!d.postedAt) continue
    const date = etDate(new Date(d.postedAt))
    if (date < from || date > to) continue
    const row = days.get(date) || { total: 0, byPlatform: {} }
    row.total++
    row.byPlatform[d.platform] = (row.byPlatform[d.platform] || 0) + 1
    days.set(date, row)
    byPlatform[d.platform] = (byPlatform[d.platform] || 0) + 1
    const hit = byKey.get(postKey(d.externalPostId)) || byKey.get(postKey(d.postUrl))
    const l = hit?.likeCount || 0, c = hit?.commentCount || 0, s = hit?.shareCount || 0
    likes += l; comments += c; shares += s
    items.push({ date, platform: d.platform, postUrl: d.postUrl || "", snippet: String(d.text || "").slice(0, 300), likes: l, comments: c, shares: s, engagement: l + c + s })
  }
  const postsByDay = [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v }))
  items.sort((a, b) => b.engagement - a.engagement)
  return {
    totals: { posts: items.length, likes, comments, shares, engagement: likes + comments + shares },
    byPlatform,
    postsByDay,
    topPosts: items.slice(0, 10),
  }
}
