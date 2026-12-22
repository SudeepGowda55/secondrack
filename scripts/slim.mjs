// Keep only the fields the app uses, from .cache/recalls.json into data/recalls.json.gz
import { readFileSync, writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
const text = (s) => (s ?? "").replace(/\s+/g, " ").trim()
const names = (a) => (a ?? []).map((x) => text(x.Name)).filter(Boolean)
const all = JSON.parse(readFileSync(".cache/recalls.json", "utf8")).map((r) => ({
  number: r.RecallNumber,
  date: r.RecallDate.slice(0, 10),
  title: text(r.Title),
  url: r.URL,
  description: text(r.Description),
  products: names(r.Products),
  firms: names([...(r.Manufacturers ?? []), ...(r.Importers ?? []), ...(r.Distributors ?? [])]),
  hazard: names(r.Hazards).join(" "),
  remedy: names(r.Remedies).join(" "),
  sold: names(r.Retailers).join(" "),
  image: r.Images?.[0]?.URL ?? null,
}))
all.sort((a, b) => b.date.localeCompare(a.date))
const out = gzipSync(JSON.stringify(all), { level: 9 })
writeFileSync("data/recalls.json.gz", out)
console.log(all.length, "recalls", (out.length / 1e6).toFixed(2), "MB")
