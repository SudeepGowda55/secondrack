// The seeded draw set 5's notices were picked from, so they weren't chosen for being easy.  node scripts/draw-5.mjs
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
const all = JSON.parse(gunzipSync(readFileSync("data/recalls.json.gz")))
const used = new Set(["cases", "cases-2", "cases-3", "cases-4"].flatMap((f) => JSON.parse(readFileSync(`data/${f}.json`)).cases.map((c) => c.recall)))
let s = 20261223
const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
const kinds = { stroller: /stroller/i, crib: /crib|bassinet|play ?yard/i, heater: /heater/i, toy: /\btoys?\b|doll|puzzle/i, kitchen: /kettle|cooker|blender|toaster|mug|coffee/i, lamp: /lamp|light|candle/i }
for (const [kind, re] of Object.entries(kinds)) {
  const list = all.filter((n) => re.test(n.title) && n.date > "2009" && !used.has(n.number) && n.description.length > 250 && /\d/.test(n.description))
  for (let i = 0; i < 3; i++) { const n = list[Math.floor(r() * list.length)]; console.log(kind, n.number, n.date, n.title) }
}
