import assert from "node:assert/strict";
import * as M from "../src/lib/competitors/source-only-core.ts";
const { sourceOnlyIds } = ((M as any).default ?? M) as typeof M;

const h = sourceOnlyIds([
  { ownerType: "INTERNAL", competitorIds: ["g1", "shared"] },
  { ownerType: "CAMPAIGN", competitorIds: ["w1", "w2", "shared"] },
  { ownerType: "CLIENT", competitorIds: ["v1"] },
]);
assert.deepEqual([...h].sort(), ["v1", "w1", "w2"]);
assert.equal(sourceOnlyIds([]).size, 0);
assert.equal(sourceOnlyIds([{ ownerType: null, competitorIds: ["x"] }]).has("x"), true);
console.log("source-only: 3/3 ok");
