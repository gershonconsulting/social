/**
 * Finds the post we already hold for a re-collected LinkedIn post that has no
 * id of its own ("lih-…" fingerprint), so it is updated and not counted twice.
 *
 * 1. Same opening text (first 60 characters), as before.
 * 2. v4.100.2: extensions 0.29.2-0.29.3 stored the author's headline in front
 *    of the text of posts from personal profiles. 0.29.4 sends the text alone,
 *    so a stored "lih-" post whose text contains the new opening further in,
 *    is the same post.
 */
export type StoredPost = { externalPostId: string; postTextSnippet: string | null };

const flat = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();

export function storedPostFinder(existing: StoredPost[]): (text: string | null | undefined) => string | undefined {
  const byText = new Map<string, string>();
  const fingerprinted: Array<{ id: string; text: string }> = [];
  for (const e of existing) {
    const t = flat(e.postTextSnippet);
    const k = t.slice(0, 60).trim();
    if (k.length >= 20 && !byText.has(k)) byText.set(k, e.externalPostId);
    if (e.externalPostId.startsWith("lih-")) fingerprinted.push({ id: e.externalPostId, text: t });
  }
  return (text) => {
    const k = flat(text).slice(0, 60).trim();
    if (k.length < 20) return undefined;
    return byText.get(k) ?? (k.length >= 40 ? fingerprinted.find((f) => f.text.indexOf(k) > 0)?.id : undefined);
  };
}
