/** Client posting for one week, in the weekly board's format. Pure. */
export type ClientWeek = { name: string; posts: number; prev: number; broken: number };

export function postingWeekly(rows: ClientWeek[], over: boolean) {
  const sum = (k: "posts" | "prev" | "broken") => rows.reduce((n, r) => n + r[k], 0);
  const posts = sum("posts"), prev = sum("prev"), broken = sum("broken"), silent = rows.filter((r) => !r.posts).length;
  // A silent client is only a problem once the week is over.
  const quiet = over ? "red" : "amber";
  return {
    metrics: [
      { label: "Posts seen on client pages", value: posts, tone: posts >= prev ? "green" : "amber", hint: `${prev} the week before` },
      { label: "Active campaign clients", value: rows.length, tone: "grey" },
      { label: "Clients with no post", value: silent, tone: silent ? quiet : "green" },
      { label: "Broken connections", value: broken, tone: broken ? "red" : "green" },
    ],
    table: {
      columns: ["Client", "Posts", "Week before", "Broken connections"],
      rows: [...rows].sort((a, b) => b.posts - a.posts || a.name.localeCompare(b.name)).map((r) => [r.name, { v: r.posts, tone: r.posts ? "green" : quiet }, r.prev, { v: r.broken, tone: r.broken ? "red" : "grey" }]),
    },
    sourceNote: "every post collected, whoever published it",
  };
}
