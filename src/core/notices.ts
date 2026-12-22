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

// What volunteers say, and what a US notice calls it
const SAME: Record<string, string> = {
  pushchair: "stroller", pram: "stroller", buggy: "stroller", stroller: "stroller", cot: "crib", kettle: "kettle", hob: "cooktop",
  topper: "mattress", telly: "television", nappy: "diaper", torch: "flashlight", jumper: "sweater", mug: "mug", cooker: "cooker",
  colour: "color", grey: "gray", engine: "truck", wand: "wand", thermos: "tumbler", dummy: "pacifier", hoover: "vacuum",
}
const SKIP = new Set("a an and the of on in it its is says say with for to that has have from under front back side top bottom label tag one two three this about off out no my some very big small old black white red blue gray green pink silver yellow".split(" "))

export const words = (s: string) =>
  (s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f®™]/g, "").replace(/['’]/g, "").match(/[a-z0-9]+/g) ?? [])
    .map((w) => w.replace(/(?<=[a-z]{3})s$/, ""))
    .map((w) => SAME[w] ?? w)

type Doc = { notice: Notice; counts: Map<string, number>; heading: Set<string>; joined: string; length: number }
function index(notice: Notice): Doc {
  const heading = words(`${notice.title} ${notice.products.join(" ")}`)
  const tokens = [...heading, ...heading, ...heading, ...words(notice.description), ...words(notice.firms.join(" "))]
  const counts = new Map<string, number>()
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1)
  return { notice, counts, heading: new Set(heading), joined: heading.join(""), length: tokens.length }
}

export const SNAPSHOT = "2026-12-23"
let docs: Doc[] = []
let seenIn = new Map<string, number>()
let average = 1
const byNumber = new Map<string, Notice>()

export function addNotices(list: Notice[]) {
  docs = [...docs, ...list.filter((n) => !byNumber.has(n.number)).map(index)]
  for (const n of list) byNumber.set(n.number, n)
  seenIn = new Map()
  for (const d of docs) for (const t of d.counts.keys()) seenIn.set(t, (seenIn.get(t) ?? 0) + 1)
  average = docs.reduce((a, d) => a + d.length, 0) / docs.length
}
export function loadSnapshot(path: string) {
  addNotices(JSON.parse(gunzipSync(readFileSync(path)).toString()))
}
export const getNotice = (number: string) => byNumber.get(number)
export const countNotices = () => docs.length

/** BM25 over title, product, maker and description. No model: this runs on every keystroke's worth of traffic for free. */
export function search(text: string, limit: number): Notice[] {
  const terms = [...new Set(words(text))].filter((t) => !SKIP.has(t) && t.length > 1)
  const pairs = terms.slice(1).map((t, i) => terms[i] + t)
  const ranked = docs
    .map((d) => {
      let score = 0
      for (const t of terms) {
        const f = d.counts.get(t)
        if (!f) continue
        const df = seenIn.get(t)!
        const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5))
        score += (d.heading.has(t) ? 1.6 : 1) * (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / average))
      }
      // "blendjet" on the item, "Blend Jet" in the notice, and the other way round
      for (const p of pairs) if (p.length > 6 && d.joined.includes(p)) score += 4
      return { notice: d.notice, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.notice.date.localeCompare(a.notice.date))
  return ranked.filter((x) => x.score >= Math.max(5, ranked[0].score * 0.45)).slice(0, limit).map((x) => x.notice)
}
