// What the free steps get right: is the notice on the list, and is the first question the deciding one? No model calls.
import { readFileSync } from "node:fs"
import { getNotice, loadSnapshot, search } from "../src/core/notices.ts"
import { pickQuestion } from "../src/core/question.ts"
loadSnapshot("data/recalls.json.gz")
const files = process.argv.slice(2).length ? process.argv.slice(2) : ["data/cases.json", "data/cases-2.json", "data/cases-3.json", "data/cases-4.json"]
const total = { n: 0, top3: 0, top8: 0, withBrand8: 0, first: 0, second: 0 }
for (const f of files) for (const c of JSON.parse(readFileSync(f)).cases) {
  const at = (q) => search(q, 8).findIndex((n) => n.number === c.recall) + 1
  const a = at(c.says), b = at(`${c.says} ${c.label.brand ?? ""}`)
  const is = (field) => field && (c.decider.includes(field) || (field === "date" && c.decider.some((d) => d.startsWith("dial"))) || (field === "model" && c.decider.includes("sku")))
  const q1 = pickQuestion(getNotice(c.recall)), q2 = q1 && pickQuestion(getNotice(c.recall), [q1.field])
  total.n++; total.top3 += a > 0 && a < 4; total.top8 += a > 0; total.withBrand8 += b > 0; total.first += !!is(q1?.field); total.second += !!(is(q1?.field) || is(q2?.field))
  console.log(c.id.padEnd(22), `list ${a || "-"}`.padEnd(8), `+brand ${b || "-"}`.padEnd(10), is(q1?.field) ? "ok  " : "MISS", q1?.field, "/", c.decider.join(), "|", (q1?.where ?? "NO PLACE").slice(0, 130))
}
console.log(total)
