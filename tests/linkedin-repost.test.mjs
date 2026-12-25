// Extension 0.29.1 — reposts, long headers and media-only posts are read.
// Arc Sustainability / Green Toolkit / Pilot500 (Dec 2026): "posts are on the
// page but none could be read". A repost holds two "Feed post" headings, so
// the old climb stopped at the header and never saw the date line.
//   node tests/linkedin-repost.test.mjs
import fs from "node:fs";
import vm from "node:vm";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };

// Minimal DOM: elements with text lines, children, attributes.
class El {
  constructor(tag, { text = null, attrs = {}, children = [] } = {}) {
    this.tag = tag; this.text = text; this.attrs = attrs; this.children = []; this.parentElement = null;
    children.forEach((c) => this.append(c));
  }
  append(c) { c.parentElement = this; this.children.push(c); return this; }
  get innerText() { return this.text !== null ? this.text : this.children.map((c) => c.innerText).filter(Boolean).join("\n"); }
  get innerHTML() { return this.children.map((c) => c.innerText).join(""); }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  all() { const out = []; const walk = (e) => e.children.forEach((c) => { out.push(c); walk(c); }); walk(this); return out; }
  matches(sel) {
    return sel.split(",").some((s) => {
      s = s.trim();
      let m = s.match(/^(\w+)?\[([\w-]+)(\^=|\*=|=)?(?:["']([^"']*)["'])?\]$/);
      if (m) {
        if (m[1] && m[1] !== this.tag) return false;
        const v = this.getAttribute(m[2]);
        if (v === null) return false;
        if (!m[3]) return true;
        if (m[3] === "^=") return v.startsWith(m[4]);
        if (m[3] === "*=") return v.includes(m[4]);
        return v === m[4];
      }
      return s === this.tag;
    });
  }
  querySelectorAll(sel) { return this.all().filter((e) => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
const t = (s) => new El("span", { text: s });
const ctrl = (co) => new El("button", { attrs: { "aria-label": "Open control menu for post by " + co } });

function plainPost(co, date, body) {
  return new El("div", { children: [t("Feed post"), ctrl(co), t(co), t("1,204 followers"), t(date + " •"), t(body), t("12"), t("3 comments")] });
}
// Repost: outer heading + header, then the shared post with its own heading.
function repost(co, person, date, body) {
  return new El("div", { children: [
    new El("div", { children: [t("Feed post"), t(co + " reposted this"), ctrl(co)] }),
    new El("div", { children: [t("Feed post"), t(person), t(person), t("• 3rd+"), t("Founder | Net zero for film & TV"), t(date + " • Edited •"), t("Follow"), t(body), t("7")] }),
  ] });
}
function longHeader(co, date, body) {
  return new El("div", { children: [t("Feed post"), ctrl(co), t(co + " reposted this"), t("Jane Doe"), t("Jane Doe"), t("Verified"), t("She/Her"), t("• 2nd"), t("Sustainability lead"), t("Visit my website"), t(date + " •"), t(body)] });
}
function mediaOnly(co, date) {
  return new El("div", { children: [t("Feed post"), ctrl(co), t(co), t(date + " •"),
    new El("img", { attrs: { alt: "Crew planting trees on set", src: "https://media.licdn.com/dms/image/feedshare-x.jpg" } }), t("Like"), t("Comment"), t("Repost"), t("Send")] });
}
const ad = new El("div", { children: [t("Feed post"), t("Promoted"), t("Buy our thing")] });

function page(cards) {
  const feed = new El("div", { children: cards });
  const body = new El("body", { children: [new El("h1", { text: "Arc Sustainability" }), feed] });
  return body;
}

const code = fs.readFileSync("extension-src/gx-linkedin.js", "utf8");
async function run(body, path = "/company/arc-sustainability/posts/") {
  const ctx = {
    console, Date, Math, Object, Array, String, JSON, parseInt, parseFloat, Promise, decodeURIComponent,
    setTimeout: (f) => setTimeout(f, 0), setInterval: (f) => setInterval(f, 1), clearInterval,
    location: { href: "https://www.linkedin.com" + path, pathname: path, origin: "https://www.linkedin.com" },
    window: { scrollBy() {} },
    document: { body, title: "Arc Sustainability | LinkedIn", querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s) },
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.linkedinDomScraper(1);
}

// 1. A repost-only page is read (was: 0 posts + "none could be read").
let r = await run(page([ad, repost("Arc Sustainability", "Sam Lee", "2w", "Our BAFTA albert training is open"), repost("Arc Sustainability", "Kim Ray", "1mo", "Carbon calculators compared")]));
ok(r.posts.length === 2, "repost-only page: 2 posts read (" + r.posts.length + ", " + (r.error || "") + ")");
ok(r.posts[0] && /BAFTA albert/.test(r.posts[0].postTextSnippet), "repost text is the shared post's text");
ok(r.posts[0] && Date.now() - Date.parse(r.posts[0].publishedAtUtc) > 13 * 86400000, "repost date read (2w)");

// 2. Date line below a long header (line 11) is found.
r = await run(page([longHeader("Green Toolkit", "3d", "New guide for greener sets")]));
ok(r.posts.length === 1 && /greener sets/.test(r.posts[0].postTextSnippet), "date line past line 8 is found");

// 3. An image-only post is kept, named by its image.
r = await run(page([mediaOnly("Pilot500", "5d")]));
ok(r.posts.length === 1 && /^\[image\] Crew planting/.test(r.posts[0].postTextSnippet), "image-only post kept (" + (r.posts[0] && r.posts[0].postTextSnippet) + ")");

// 4. Normal posts are read as before, ads skipped, mixed with reposts.
r = await run(page([plainPost("Ecoprod", "1d", "Hello from Ecoprod"), ad, repost("Ecoprod", "Ana", "4d", "Shared news"), plainPost("Ecoprod", "Sep 30", "Older post")]));
ok(r.posts.length === 3, "mixed page: 3 posts, ad skipped (" + r.posts.length + ")");
ok(r.posts.find((p) => /Hello from Ecoprod/.test(p.postTextSnippet)), "plain post text unchanged");

// 5. Truly unreadable card: error now says what the card looked like.
r = await run(page([new El("div", { children: [t("Feed post"), ctrl("X Co"), t("X Co"), t("no date here")] })]));
ok(r.posts.length === 0 && /none could be read .* — no date line in: .*X Co \| no date here/.test(r.error || ""), "error carries the first card's lines (" + r.error + ")");

// 6. 0.29.2: date line written with a middle dot (Valos' competitors, Dec 2026).
r = await run(page([new El("div", { children: [t("Feed post"), ctrl("IDDI"), t("IDDI"), t("·"), t("Follow"), t("2,310 followers"), t("1w · Edited ·"), t("Biostatistics webinar on Jan 14"), t("9"), t("2 comments")] })]));
ok(r.posts.length === 1 && /webinar on Jan 14/.test(r.posts[0].postTextSnippet), "middle-dot date line read (" + (r.error || r.posts.length) + ")");
ok(r.posts[0] && Date.now() - Date.parse(r.posts[0].publishedAtUtc) > 6 * 86400000, "middle-dot date parsed (1w)");
ok(r.posts[0] && r.posts[0].likeCount === 9 && r.posts[0].commentCount === 2, "counts still read on the middle-dot layout");

// 7. 0.29.2: date alone on its line, the dot on the next one.
r = await run(page([new El("div", { children: [t("Feed post"), ctrl("Rho Inc."), t("RHO Inc."), t("·"), t("Follow"), t("5d"), t("·"), t("Edited"), t("Our team at SCDM")] })]));
ok(r.posts.length === 1 && r.posts[0].postTextSnippet === "Our team at SCDM", "date alone on its line: body starts after the dot and Edited (" + (r.posts[0] && r.posts[0].postTextSnippet) + ")");

// 8. Numbers and follower lines are never taken for a date.
r = await run(page([new El("div", { children: [t("Feed post"), ctrl("Y Co"), t("Y Co"), t("1,204 followers"), t("12"), t("3 comments")] })]));
ok(r.posts.length === 0, "follower count and bare numbers are not dates");

// 9. 0.29.4: an ad alone (page without posts) is not "layout changed".
r = await run(page([ad]));
ok(r.posts.length === 0 && /^no posts found on the page \(only an ad/.test(r.error || ""), "ad-only page is named as such (" + r.error + ")");

// 10. 0.29.4: the ad shows first, the posts load later: they are read.
{
  const feed = page([ad]);
  setTimeout(() => feed.children[1].append(plainPost("Altavia", "1w", "Loaded late")), 6);
  r = await run(feed);
  ok(r.posts.length === 1 && /Loaded late/.test(r.posts[0].postTextSnippet), "posts that load after the ad are read (" + (r.error || r.posts.length) + ")");
}

// 11. 0.29.4: personal profile, headline after the date (WALLIX' CEO, seen live 2026-12-25).
const personal = (date, body, site) => new El("div", { children: [t("Feed post"), ctrl("Jean-Noël de GALZAIN"), t("Jean-Noël de GALZAIN"), t(date), t("·"), t("Founder & CEO at WALLIX Group | Identity and Access Management"), ...(site ? [t("Visit my website")] : []), t(body)] });
const inPath = "/in/jndegalzain-cybersecurity/recent-activity/all/";
r = await run(page([personal("1w", "Le livre blanc sur la confiance", true), personal("2w", "Merci au Forum INCYBER", true)]), inPath);
ok(r.posts.length === 2 && r.posts[0].postTextSnippet === "Le livre blanc sur la confiance" && r.posts[1].postTextSnippet === "Merci au Forum INCYBER", "headline and website link are not post text (" + r.posts.map((p) => p.postTextSnippet).join(" / ") + ")");
r = await run(page([plainPost("Ecoprod", "1d", "We are hiring"), new El("div", { children: [t("Feed post"), ctrl("Ecoprod"), t("Ecoprod"), t("3d •"), t("We are hiring"), t("A second role is open")] })]));
ok(r.posts.length === 2 && r.posts.every((p) => /We are hiring/.test(p.postTextSnippet)), "company pages: a repeated first line stays in the text");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
