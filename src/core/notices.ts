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

/** Returns how many were new. */
export function addNotices(list: Notice[]): number {
  const fresh = list.filter((n) => !byNumber.has(n.number))
  if (!fresh.length) return 0
  docs = [...docs, ...fresh.map(index)]
  for (const n of fresh) byNumber.set(n.number, n)
  seenIn = new Map()
  for (const d of docs) for (const t of d.counts.keys()) seenIn.set(t, (seenIn.get(t) ?? 0) + 1)
  average = docs.reduce((a, d) => a + d.length, 0) / docs.length
  return fresh.length
}
export function loadSnapshot(path: string | URL) {
  addNotices(JSON.parse(gunzipSync(readFileSync(path)).toString()))
}
export const getNotice = (number: string) => byNumber.get(number)
export const countNotices = () => docs.length

export const LISTED = 8
/** BM25 over title, product, maker and description. No model, so looking is free. */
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
  const found = ranked.filter((x) => x.score >= Math.max(5, ranked[0].score * 0.45)).slice(0, limit).map((x) => x.notice)
  // Notices for one product trade places so the newest comes first: a recall is often widened later
  const newest = Map.groupBy([...found].sort((a, b) => b.date.localeCompare(a.date)), productOf)
  return found.map((n) => newest.get(productOf(n))!.shift()!)
}

const productOf = (n: Notice) => words(n.products[0] ?? n.title).join(" ")
const codes = (s: string) => (s.toUpperCase().match(/[A-Z0-9][A-Z0-9_./-]*[A-Z0-9]/g) ?? []).map((c) => c.replace(/[^A-Z0-9]/g, ""))
/** Other notices on the volunteer's list for the same product, or that print the model, serial or lot just read. Newest first. */
export function alsoFor(says: string, notice: Notice, read: string[]): string[] {
  const values = read.map((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "")).filter((v) => v.length > 2 && /\d/.test(v))
  return search(says, LISTED)
    .filter((n) => n.number !== notice.number && (productOf(n) === productOf(notice) || codes(`${n.title} ${n.products.join(" ")} ${n.description}`).some((c) => values.includes(c))))
    .sort((a, b) => b.date.localeCompare(a.date)).map((n) => n.number)
}

const KINDS: Record<string, string> = { stroller: "stroller", cot: "crib|bassinet|crib mattress|play ?yard", heater: "heater", toy: "toy|doll|playset|ride-on", kitchen: "cooker|blender|kettle|mug|toaster|fryer|coffee", lamp: "lamp|light" }
/** Makers with the most notices for a kind of item, so a volunteer can tap a brand instead of typing it. */
export function brandsFor(kind: string): string[] {
  const re = KINDS[kind] && new RegExp(`\\b(${KINDS[kind]})s?\\b`, "i")
  if (!re) return []
  const count = new Map<string, { maker: string; n: number }>()
  for (const { notice } of docs) {
    // Titles read "Graco Recalls ..." or "Recall of ...". Only the first form names the maker cleanly.
    const maker = re.test(notice.title) ? notice.title.match(/^([A-Z][\w.&'’é -]{1,22}?) (?:Expands |Voluntarily |Reannounces )?Recalls?\b/)?.[1] : null
    if (!maker || maker.includes("CPSC")) continue
    const id = maker.toLowerCase().replace(/[^a-z]/g, "")
    count.set(id, { maker: count.get(id)?.maker ?? maker, n: (count.get(id)?.n ?? 0) + 1 })
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, 9).map((c) => c.maker)
}
