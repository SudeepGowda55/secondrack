// Pull every CPSC recall, one request per year, into .cache/recalls.json
import { writeFileSync } from "node:fs"
const all = []
for (let y = 1973; y <= new Date().getFullYear(); y++) {
  const u = `https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart=${y}-01-01&RecallDateEnd=${y}-12-31`
  const r = await fetch(u, { signal: AbortSignal.timeout(90_000) })
  if (!r.ok) throw new Error(`${y}: HTTP ${r.status}`)
  const d = await r.json()
  all.push(...d)
  console.log(y, d.length)
}
const uniq = [...new Map(all.map((r) => [r.RecallID, r])).values()]
writeFileSync(".cache/recalls.json", JSON.stringify(uniq))
console.log("total", all.length, "unique", uniq.length)
