import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"

export type Notice = {
  number: string
  date: string
  title: string
  url: string
  description: string
  products: string[]
  firms: string[]
  hazard: string
  remedy: string
  sold: string
  image: string | null
}

const notices: Notice[] = JSON.parse(
  gunzipSync(readFileSync(`${process.cwd()}/data/recalls.json.gz`)).toString(),
)
const byNumber = new Map(notices.map((n) => [n.number, n]))
export const getNotice = (number: string) => byNumber.get(number)

const words = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f®™]/g, "").replace(/['’]/g, "").match(/[a-z0-9]+/g) ?? []
const stem = (w: string) => w.replace(/(?<=[a-z]{3})s$/, "")

// BM25 over title and product (counted three times) and description
const docs = notices.map((n) => {
  const tokens = [...Array(3).fill(`${n.title} ${n.products.join(" ")}`), n.description, n.firms.join(" ")]
    .flatMap(words)
    .map(stem)
  const counts = new Map<string, number>()
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1)
  return { n, counts, length: tokens.length, text: ` ${words(`${n.title} ${n.products.join(" ")} ${n.description} ${n.firms.join(" ")}`).join(" ")} ` }
})
const averageLength = docs.reduce((a, d) => a + d.length, 0) / docs.length
const seenIn = new Map<string, number>()
for (const d of docs) for (const t of d.counts.keys()) seenIn.set(t, (seenIn.get(t) ?? 0) + 1)

/** Best first, without the long weak tail. A known brand must be named; without one the kind of product must be. */
export function search(query: string, product: string, brand: string | null, limit: number): Notice[] {
  const kind = words(product).map(stem)
  const terms = [...new Set([...kind, ...words(query).map(stem)])]
  const mustContain = brand && ` ${words(brand).join(" ")} `
  const ranked = docs
    .filter((d) => (mustContain ? d.text.includes(mustContain) : kind.some((k) => d.counts.has(k))))
    .map((d) => {
      let score = 0
      for (const t of terms) {
        const f = d.counts.get(t)
        if (!f) continue
        const df = seenIn.get(t)!
        const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5))
        score += (kind.includes(t) ? 2 : 1) * (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / averageLength))
      }
      return { n: d.n, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.n.date.localeCompare(a.n.date))
  return ranked.filter((x) => x.score >= ranked[0].score * 0.5).slice(0, limit).map((x) => x.n)
}
