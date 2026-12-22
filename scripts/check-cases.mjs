// Fail if any frozen quote is not word for word in its notice
import assert from "node:assert"
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
const notices = new Map(JSON.parse(gunzipSync(readFileSync("data/recalls.json.gz"))).map((r) => [r.number, r]))
for (const file of ["data/cases.json", "data/cases-2.json", "data/cases-3.json", "data/cases-4.json", "data/cases-5.json"]) {
  const { cases } = JSON.parse(readFileSync(file))
  assert.equal(cases.length, 12)
  for (const c of cases) assert(notices.get(c.recall)?.description.includes(c.quote), `${c.id}: quote not in ${c.recall}`)
  const count = (k) => Object.entries(Object.groupBy(cases, (c) => c[k])).map(([v, l]) => `${v} ${l.length}`).join(", ")
  console.log(`${file}: 12 quotes found word for word. ${count("truth")}. ${count("shelf")}.`)
}
