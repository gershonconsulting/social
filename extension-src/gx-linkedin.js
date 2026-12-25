// LinkedIn company-page reader for LinkedIn's new page layout. (extension 0.29.4)
//
// 0.13.2 — WRONG OR DEAD LINKS ARE NAMED. A tracked company whose LinkedIn link
// leads nowhere ("This page doesn't exist", /company/unavailable/) used to come
// back as "no posts on this company page", indistinguishable from a quiet
// company. It now returns an error starting with PAGE_UNAVAILABLE, which the
// daily report lists under "LinkedIn links to fix". Every post also carries the
// name printed on the page (rawPayload.pageName) so the server can flag a link
// that opens a different company's page (PAGE_MISMATCH).
//
// In autumn 2026 LinkedIn moved company pages to a new layout: the old post
// containers (div.feed-shared-update-v2) and their class names are gone, and
// posts no longer carry a link with their activity id. The collector's reader
// looked only for the old containers, found none, and sent back nothing — so a
// company that posts every week (Cytel, 2026-10-04) showed "Has never posted".
//
// This reader finds posts the way the page presents them: each post is a block
// headed "Feed post" with a "control menu for post by <company>" button. Ads
// (same heading, no control menu) are skipped. From each block it reads the
// date line ("Sep 30 • Edited •", "2d •", "3w •", "1mo •"), the post text, the
// counts, and whether there is media.
//
// Identity: the new layout no longer exposes the post id, so each post is keyed
// by a fingerprint of company + its opening text ("lih-…"). If an old-style
// activity id is still present it is used instead. The server matches a
// fingerprint to a post it already holds under its old id (same company, same
// opening text) so nothing is counted twice.
//
// If the old layout is served, the old containers are read as before.
// A page that shows posts but yields none reports an error instead of
// "no posts", so the dashboard never again says "never posted" by mistake.
//
// Must stay self-contained: it is serialised into the page by
// chrome.scripting.executeScript.

self.linkedinDomScraper = function (scrollPasses) {
  return new Promise(function (resolve) {
    var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    function parseDate(text) {
      if (!text) return null;
      var t = text.trim().toLowerCase();
      var m = t.match(/^(\d+)\s*(s|m|min|h|hr|d|w|mo|yr|y)\b/);
      if (m) {
        var n = parseInt(m[1], 10), u = m[2], ms = 0;
        if (u === "s") ms = n * 1000;
        else if (u === "m" || u === "min") ms = n * 60000;
        else if (u === "h" || u === "hr") ms = n * 3600000;
        else if (u === "d") ms = n * 86400000;
        else if (u === "w") ms = n * 7 * 86400000;
        else if (u === "mo") ms = n * 30 * 86400000;
        else ms = n * 365 * 86400000;
        return new Date(Date.now() - ms);
      }
      m = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,\s*(\d{4}))?/);
      if (m && MONTHS[m[1]] !== undefined) {
        var now = new Date();
        var y = m[3] ? parseInt(m[3], 10) : now.getFullYear();
        var d = new Date(Date.UTC(y, MONTHS[m[1]], parseInt(m[2], 10), 12));
        if (!m[3] && d.getTime() > now.getTime() + 86400000) d = new Date(Date.UTC(y - 1, MONTHS[m[1]], parseInt(m[2], 10), 12));
        return d;
      }
      return null;
    }
    function num(s) {
      var m = String(s).replace(/,/g, "").match(/^([\d.]+)\s*([KkMm]?)$/);
      if (!m) return null;
      var n = parseFloat(m[1]);
      if (m[2] === "K" || m[2] === "k") n *= 1000;
      if (m[2] === "M" || m[2] === "m") n *= 1000000;
      return Math.round(n);
    }
    function fingerprint(s) {
      var h1 = 0x811c9dc5, h2 = 0x01000193;
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
      }
      return ("00000000" + h1.toString(16)).slice(-8) + ("00000000" + h2.toString(16)).slice(-8);
    }
    function vanity() {
      var m = location.pathname.match(/\/company\/([^/]+)/);
      return m ? decodeURIComponent(m[1]).toLowerCase() : "";
    }

    var url = location.href || "";
    if (/\/(login|uas\/login|checkpoint|authwall)/i.test(url)) {
      resolve({ posts: [], error: "landed on LinkedIn login wall (session expired)" });
      return;
    }

    var UNAVAILABLE_TEXT = /this page (doesn[\u2019']?t|does not) exist|page not found|this (linkedin )?page (isn[\u2019']?t|is not) available|this page is (no longer|not) available|company (is )?unavailable/i;
    function unavailable() {
      var u = location.href || "";
      if (/\/company\/unavailable\b|\/404\b|linkedin\.com\/?(\?|#|$)|\/feed\/?(\?|#|$)/i.test(u)) return u;
      var head = ((document.body && document.body.innerText) || "").slice(0, 3000);
      return UNAVAILABLE_TEXT.test(head) ? u : null;
    }
    function pageName() {
      try {
        var h = document.querySelector("h1");
        var t = h ? (h.innerText || "").trim() : "";
        if (!t) t = String(document.title || "").split(/\s[|:]\s|:\s/)[0].trim();
        return t.replace(/\s+/g, " ").slice(0, 120);
      } catch (_) { return ""; }
    }
    var dead = unavailable();
    if (dead) {
      resolve({ posts: [], error: "PAGE_UNAVAILABLE: LinkedIn shows no company page at this link (it opened " + dead.slice(0, 120) + ")" });
      return;
    }

    var passes = 0;
    // 0.25.0: keep what was read while scrolling — on a long scroll LinkedIn
    // drops the oldest cards from the page — and press "Show more results".
    var kept = {};
    function keep() {
      try { var got = readNew(); if (!got.length) got = readOld(); got.forEach(function (p) { if (p && p.externalPostId && !kept[p.externalPostId]) kept[p.externalPostId] = p; }); } catch (_) {}
    }
    var timer = setInterval(function () {
      try { window.scrollBy(0, 1800); } catch (_) {}
      passes++;
      if ((scrollPasses || 6) > 6) {
        try {
          var more = Array.from(document.querySelectorAll("button")).find(function (b) { return /^\s*show more (results|posts)\s*$/i.test(b.innerText || ""); });
          if (more) more.click();
        } catch (_) {}
        if (passes % 3 === 0) keep();
      }
      if (passes >= (scrollPasses || 6)) { clearInterval(timer); setTimeout(harvest, 2000); }
    }, 1000);

    function readCounts(card, lines) {
      var out = { likes: null, comments: null, reposts: null };
      var labelled = card.querySelectorAll("[aria-label]");
      for (var a = 0; a < labelled.length; a++) {
        var lab = (labelled[a].getAttribute("aria-label") || "").trim();
        // "Jean-Noël de GALZAIN and 23 others" = 24 reactions.
        var o = lab.match(/\band\s+([\d.,]+\s*[KkMm]?)\s+others?$/i);
        if (o && out.likes === null) { var on = num(o[1].replace(/\s+/g, "")); if (on !== null) out.likes = on + 1; continue; }
        var m = lab.match(/^([\d.,]+\s*[KkMm]?)\s+(reactions?|likes?|comments?|reposts?)\b/i);
        if (!m) continue;
        var n = num(m[1].replace(/\s+/g, ""));
        if (n === null) continue;
        var kind = m[2].toLowerCase();
        if (/^(reaction|like)/.test(kind) && out.likes === null) out.likes = n;
        else if (/^comment/.test(kind) && out.comments === null) out.comments = n;
        else if (/^repost/.test(kind) && out.reposts === null) out.reposts = n;
      }
      for (var q = 0; q < lines.length; q++) {
        // A bare number right above "<name> and N others" is the reaction count.
        if (out.likes === null && q > 0 && /\band\s+[\d.,]+\s*[KkMm]?\s+others?$/i.test(lines[q]) && num(lines[q - 1]) !== null) out.likes = num(lines[q - 1]);
        var t = lines[q].match(/^([\d.,]+\s*[KkMm]?)\s+(comments?|reposts?)$/i);
        if (!t) continue;
        var v = num(t[1].replace(/\s+/g, ""));
        if (v === null) continue;
        if (/^comment/i.test(t[2]) && out.comments === null) out.comments = v;
        if (/^repost/i.test(t[2]) && out.reposts === null) out.reposts = v;
        // The bare number just above the first "N comments/reposts" line is the reaction count.
        if (out.likes === null && q > 0 && num(lines[q - 1]) !== null) out.likes = num(lines[q - 1]);
      }
      return out;
    }

    // 0.29.1: a post card is the block around its "control menu" button.
    // Until 0.29.0 the climb stopped as soon as the block held two "Feed post"
    // headings. A repost holds two of them (the repost and the post it shares),
    // so the climb stopped at the repost's header line, the date line was never
    // in the block and the post was dropped. Pages that mostly repost (Arc
    // Sustainability, Green Toolkit, Pilot500 — Dec 2026) yielded nothing and
    // reported "posts are on the page but none could be read". The first climb
    // is kept; when it finds no date line, the block is grown until it would
    // hold a second control-menu button (= the next post).
    var CTRL = 'button[aria-label^="Open control menu for post"]';
    function climbByHeading(btn) {
      var card = btn;
      for (var k = 0; k < 16 && card.parentElement; k++) {
        var up = card.parentElement;
        if (((up.innerText || "").match(/Feed post/g) || []).length > 1) break;
        card = up;
      }
      return card;
    }
    function climbByButton(btn) {
      var card = btn;
      for (var k = 0; k < 20 && card.parentElement; k++) {
        var up = card.parentElement;
        var n = 0;
        try { n = up.querySelectorAll(CTRL).length; } catch (_) { n = 2; }
        if (n > 1) break;
        card = up;
      }
      return card;
    }
    function linesOf(card) {
      return (card.innerText || "").split("\n").map(function (s) { return s.replace(/​/g, "").trim(); }).filter(Boolean);
    }
    // 0.29.1: the date line can sit below a long header (repost line, the
    // author's name twice, "• 3rd+", headline, "Visit my website"...): look in
    // the first 20 lines, not 8.
    // 0.29.2 (Dec 2026): LinkedIn now also writes the date line with a middle
    // dot ("2w · Edited ·") or puts the date alone on its line with the dot on
    // the next one. Only "•" was accepted, so pages on that layout (Valos'
    // competitors, WALLIX) gave "no date line in: Feed post | <Company> | ·".
    // A line counts as the date line when it starts with a date and then has a
    // dot, "Edited", or nothing else.
    var DOTS = /[•·∙⋅]/;
    function dateOf(line) {
      var head = line.split(DOTS)[0].trim();
      if (!head) return null;
      var rest = line.slice(line.indexOf(head) + head.length).trim();
      var tail = head.replace(/^(\d+\s*(s|m|min|h|hr|d|w|mo|yr|y)|[A-Za-z]{3,9}\.?\s+\d{1,2}(,\s*\d{4})?)\b/i, "").trim();
      if (tail && !/^edited$/i.test(tail)) return null;
      if (!rest && !tail && !/^(\d+\s*(s|m|min|h|hr|d|w|mo|yr|y)|[A-Za-z]{3,9}\.?\s+\d{1,2}(,\s*\d{4})?)$/i.test(head)) return null;
      return parseDate(head);
    }
    function dateIndex(lines) {
      for (var j = 0; j < Math.min(lines.length, 20); j++) {
        if (dateOf(lines[j])) return j;
      }
      return -1;
    }
    // 0.29.1: a post with no text (image, video or document only) used to be
    // dropped. It is kept, named by its media description.
    function mediaLabel(card) {
      try {
        var doc = card.querySelector("[aria-label*='page of document'], [aria-label*='Document']");
        if (doc) return "[document] " + (doc.getAttribute("aria-label") || "").slice(0, 120);
        var imgs = card.querySelectorAll("img[alt]");
        for (var i = 0; i < imgs.length; i++) {
          var alt = (imgs[i].getAttribute("alt") || "").trim();
          var src = imgs[i].getAttribute("src") || "";
          if (alt && /media|dms|feedshare/i.test(src) && !/logo|profile|photo of/i.test(alt)) return "[image] " + alt.slice(0, 200);
        }
        if (card.querySelector("video")) return "[video]";
      } catch (_) {}
      return "";
    }
    var lastMiss = null;
    // 0.29.4: on a person's activity page LinkedIn now prints the author's
    // headline (and "Visit my website") AFTER the date line, so it was stored
    // as the start of every post. A line that opens two or more of the page's
    // posts is that header, not post text. Company pages print no headline
    // there and are left alone.
    var ONPROFILE = /\/in\//.test(location.pathname);
    function afterDate(lines, di) {
      var s = di + 1;
      while (s < lines.length && /^([•·∙⋅]|Edited|Follow|Following|Visible to anyone on or off LinkedIn)$/i.test(lines[s])) s++;
      return s;
    }
    function profileHeaders(buttons) {
      var seenLines = {}, out = {};
      if (!ONPROFILE) return out;
      for (var i = 0; i < buttons.length; i++) {
        try {
          var ls = linesOf(climbByHeading(buttons[i])), d = dateIndex(ls);
          if (d < 0) continue;
          var first = ls[afterDate(ls, d)];
          if (first && first.length > 3) seenLines[first] = (seenLines[first] || 0) + 1;
        } catch (_) {}
      }
      Object.keys(seenLines).forEach(function (k) { if (seenLines[k] > 1) out[k] = true; });
      return out;
    }

    function readNew() {
      var buttons = document.querySelectorAll(CTRL);
      var posts = [], seen = {}, pageUrl = location.origin + location.pathname;
      var v = vanity();
      var headers = profileHeaders(buttons);
      for (var i = 0; i < buttons.length; i++) {
        try {
          var card = climbByHeading(buttons[i]);
          var lines = linesOf(card);
          var di = dateIndex(lines);
          if (di < 0) {
            var wider = climbByButton(buttons[i]);
            if (wider !== card) {
              var wl = linesOf(wider), wd = dateIndex(wl);
              if (wd >= 0) { card = wider; lines = wl; di = wd; }
            }
          }
          if (di < 0) { if (!lastMiss) lastMiss = "no date line in: " + lines.slice(0, 10).join(" | ").slice(0, 300); continue; }
          var publishedAt = dateOf(lines[di]);
          // 0.29.2: skip what can follow the date: a lone dot, "Edited", the
          // visibility word, "Follow".
          var start = afterDate(lines, di);
          if (start < lines.length && headers[lines[start]]) {
            start++;
            if (/^Visit my (website|store|blog|portfolio)$/i.test(lines[start] || "")) start++;
          }
          var body = [];
          var tailNums = [];
          for (var q = start; q < lines.length; q++) {
            var L = lines[q];
            if (/^…\s*more$/.test(L) || L === "·") break;
            if (num(L) !== null && q > start) break;
            // 0.29.1: the action bar is not post text (a media-only post used
            // to be stored as "Like Comment Repost Send").
            if (/^(Like|Comment|Repost|Send)$/.test(L)) break;
            body.push(L);
          }
          for (var r2 = lines.length - 1; r2 >= 0 && tailNums.length < 4; r2--) {
            var nv = num(lines[r2]);
            if (nv === null) break;
            tailNums.unshift(nv);
          }
          var text = body.join("\n").trim();
          if (!text) text = mediaLabel(card);
          if (!text) { if (!lastMiss) lastMiss = "no text after date line: " + lines.slice(0, 10).join(" | ").slice(0, 300); continue; }
          var html = card.innerHTML || "";
          var act = html.match(/urn:li:activity:(\d{15,20})/);
          var id = act ? act[1] : "lih-" + fingerprint(v + "|" + text.replace(/\s+/g, " ").slice(0, 160));
          if (seen[id]) continue;
          seen[id] = true;
          // v0.24.0: LinkedIn's post cards now end with "Like / Comment /
          // Repost / Send", so the trailing-number scan found nothing and every
          // post was sent with 0 likes. The counts live in aria-labels
          // ("13 reactions", "1 comment on …", "2 reposts of …") — read those
          // first, then the visible "N comments" / "N reposts" lines.
          var counts = readCounts(card, lines);
          if (counts.likes === null && tailNums.length) counts.likes = tailNums[0];
          posts.push({
            externalPostId: id,
            postUrl: act ? "https://www.linkedin.com/feed/update/urn:li:activity:" + act[1] + "/" : pageUrl,
            postTextSnippet: text.slice(0, 280),
            hasMedia: !!card.querySelector("img[src*='media'], video, [aria-label*='page of document']"),
            publishedAtUtc: (publishedAt || new Date()).toISOString(),
            likeCount: counts.likes || 0,
            commentCount: counts.comments || 0,
            shareCount: counts.reposts || 0,
            rawPayload: { source: "extension-v0.29.4-sdui", dateText: lines[di].slice(0, 60), counts: counts }
          });
        } catch (_) {}
      }
      return posts;
    }

    // 0.25.0: counts on the old layout (still used by the admin "Page posts" list).
    function oldCount(card, sel, re) {
      try {
        var box = card.querySelector(".social-details-social-counts");
        if (!box) return 0;
        var txt = sel ? ((box.querySelector(sel) || {}).innerText || "") : (box.innerText || "").replace(/\n/g, " ");
        var m = re ? txt.match(re) : txt.match(/([\d,.]+\s*[KkMm]?)/);
        if (!m) return 0;
        var n = parseFloat(m[1].replace(/,/g, ""));
        if (/k/i.test(m[1])) n *= 1000; else if (/m/i.test(m[1])) n *= 1000000;
        return isFinite(n) ? Math.round(n) : 0;
      } catch (_) { return 0; }
    }
    function readOld() {
      var cards = document.querySelectorAll("div.feed-shared-update-v2, div.update-components-update-v2");
      var posts = [], seen = {};
      for (var i = 0; i < cards.length; i++) {
        try {
          var card = cards[i];
          var textEl = card.querySelector(".update-components-text, .feed-shared-update-v2__description-wrapper");
          var text = textEl ? (textEl.innerText || "").trim() : "";
          var urn = card.getAttribute("data-urn") || "";
          var linkEl = card.querySelector("a[href*='urn:li:activity:'], a[href*='/feed/update/']");
          var href = linkEl ? (linkEl.getAttribute("href") || "") : "";
          var idm = (urn + " " + href).match(/activity[:-](\d{10,})/);
          if (!text || !idm || seen[idm[1]]) continue;
          seen[idm[1]] = true;
          var timeEl = card.querySelector(".update-components-actor__sub-description span");
          var timeStr = timeEl ? (timeEl.innerText || "").trim() : "";
          posts.push({
            externalPostId: idm[1],
            postUrl: "https://www.linkedin.com/feed/update/urn:li:activity:" + idm[1] + "/",
            postTextSnippet: text.slice(0, 280),
            hasMedia: !!card.querySelector("video, .update-components-image, .update-components-video"),
            publishedAtUtc: (parseDate(timeStr.split("•")[0]) || new Date()).toISOString(),
            likeCount: oldCount(card, ".social-details-social-counts__reactions-count", null),
            commentCount: oldCount(card, null, /([\d,.]+\s*[KkMm]?)\s+comments?/i),
            shareCount: oldCount(card, null, /([\d,.]+\s*[KkMm]?)\s+reposts?/i),
            rawPayload: { source: "extension-v0.25.0-legacy-layout", timeText: timeStr.slice(0, 60) }
          });
        } catch (_) {}
      }
      return posts;
    }

    var waits = 0;
    function harvest() {
      try {
        var posts = readNew();
        if (!posts.length) posts = readOld();
        if (Object.keys(kept).length) {
          var have = {};
          posts.forEach(function (p) { have[p.externalPostId] = true; });
          Object.keys(kept).forEach(function (k) { if (!have[k]) posts.push(kept[k]); });
        }
        if (!posts.length) posts = readOld();
        if (posts.length) {
          var name = pageName();
          if (name) posts.forEach(function (p) { p.rawPayload = Object.assign({}, p.rawPayload || {}, { pageName: name, pageUrl: location.href.slice(0, 200) }); });
          resolve({ posts: posts });
          return;
        }
        var deadNow = unavailable();
        if (deadNow) {
          resolve({ posts: [], error: "PAGE_UNAVAILABLE: LinkedIn shows no company page at this link (it opened " + deadNow.slice(0, 120) + ")" });
          return;
        }
        var bodyText = (document.body && document.body.innerText || "");
        if (/no posts yet|hasn'?t posted/i.test(bodyText.slice(0, 4000))) {
          resolve({ posts: [], error: "no posts on this company page" });
        } else if (/Feed post/.test(bodyText) && !document.querySelectorAll(CTRL).length) {
          // 0.29.4: "Feed post" with no post menu is an ad. LinkedIn shows it
          // before the company's posts have loaded, and alone on a page that
          // has none (Arc Sustainability, Pilot500, Geometry — seen 2026-12-25).
          // Wait for the posts, then say what is on the page; it used to be
          // reported as "LinkedIn layout changed again".
          if (waits < 10) {
            waits++;
            try { window.scrollBy(0, waits % 2 ? -600 : 1800); } catch (_) {}
            setTimeout(harvest, 2000);
            return;
          }
          resolve({ posts: [], error: "no posts found on the page (only an ad is shown: the page has no posts, or they did not load)" });
        } else if (/Feed post/.test(bodyText)) {
          // 0.29.1: say what the first unreadable card looked like, so the
          // daily report shows the cause instead of a guess.
          resolve({ posts: [], error: "posts are on the page but none could be read (LinkedIn layout changed again)" + (lastMiss ? " — " + lastMiss : "") });
        } else {
          resolve({ posts: [], error: "no posts found on the page (it may not have loaded)" });
        }
      } catch (e) {
        resolve({ posts: [], error: "scrape exception: " + ((e && e.message) || String(e)).slice(0, 200) });
      }
    }
  });
};
