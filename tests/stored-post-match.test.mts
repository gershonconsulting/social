import assert from "node:assert/strict";
import * as M from "../src/lib/collect/stored-post-match";
const { storedPostFinder } = ((M as any).default ?? M) as typeof M;
const head = "Founder & CEO at WALLIX Group | Global leader in Identity and Access Management ";
const body = "Je suis heureux de vous présenter le livre blanc sur la confiance numérique";
const f = storedPostFinder([
  { externalPostId: "7123", postTextSnippet: "An older post kept under its real activity id, unchanged" },
  { externalPostId: "lih-a", postTextSnippet: head + "Visit my website\n" + body },
  { externalPostId: "7999", postTextSnippet: "Quoting someone: " + "a sentence that is long enough to be matched inside another" },
]);
assert.equal(f("An older post kept under its real activity id, unchanged"), "7123", "same opening text");
assert.equal(f(body), "lih-a", "headline-polluted copy is the same post");
assert.equal(f("a sentence that is long enough to be matched inside another"), undefined, "never matches inside a post with a real id");
assert.equal(f("Je suis heureux"), undefined, "short text is not matched");
assert.equal(f(null), undefined);
console.log("stored-post-match: 5/5");
