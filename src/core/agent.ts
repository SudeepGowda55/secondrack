import { type Card, type Check, type Field, FIELDS, readNotice, type Unit } from "./card.ts"
import { inRange, nearMiss, type Result, startsWith, textMatch } from "./compare.ts"
import { ask, user } from "./model.ts"
import { type Notice, search } from "./notices.ts"

export type Verdict = "match" | "outside" | "unknown"
/** value null means the volunteer could not find it */
export type Answer = { field: Field | "brand"; value: string | null }
export type Question = { field: Field | "brand"; text: string; where: string | null; options: string[]; from: string[] }
export type Finding = { number: string; title: string; url: string; verdict: Verdict; reasons: string[]; quotes: string[] }
export type Step =
  | { type: "ask"; question: Question; candidates: { number: string; title: string }[] }
  | { type: "done"; verdict: Verdict | "none"; note: string; findings: Finding[] }

const MAX_QUESTIONS = 6
const LABEL: Record<Field | "brand", string> = {
  brand: "brand name", name: "product or version name", model: "model number", lot: "lot or batch number", serial: "serial number",
  date: "date code or manufacture date", dial_year: "number the year arrow points to", dial_month: "number the month arrow points to",
  sku: "SKU", upc: "UPC number",
}

type Item = { product: string; other_words: string[]; brand: string | null; label: { field: Field; value: string }[] }

async function describe(says: string): Promise<Item> {
  const item = await ask<Item>(
    `A thrift store volunteer describes a donated item. Turn it into search words for US product recall notices.
product: what US notices call this kind of thing, singular, one to three words (for example "crib" for a cot).
other_words: up to five words from the description, or their US equivalents, that notices would also use.
brand: the brand or maker only if the description states it, copied exactly. Otherwise null.
label: names or numbers the volunteer read off the item, copied exactly. Leave empty if none.`,
    [user(says)], "item",
    {
      type: "object", required: ["product", "other_words", "brand", "label"],
      properties: {
        product: { type: "string" }, other_words: { type: "array", items: { type: "string" } }, brand: { type: ["string", "null"] },
        label: { type: "array", items: { type: "object", required: ["field", "value"], properties: { field: { type: "string", enum: FIELDS }, value: { type: "string" } } } },
      },
    }, 300,
  )
  const said = (s: string | null) => !!s && says.toLowerCase().includes(s.toLowerCase())
  return { ...item, brand: said(item.brand) ? item.brand : null, label: (item.label ?? []).filter((l) => said(l.value)) }
}

/** The model may only strike out notices about a different kind of product. */
async function sameKind(says: string, product: string, brand: string | null, notices: Notice[]): Promise<Notice[]> {
  if (!notices.length) return []
  const { different } = await ask<{ different: string[] }>(
    `You compare a donated item with recall notices. List in "different" the numbers of notices that are about a different kind of product, or a product the description clearly rules out. When unsure, leave the notice out of the list. Never judge whether the item is recalled.`,
    [user(`Item: ${brand ? `${brand} ` : ""}${product}. ${says}\n\n${notices.map((n) => `${n.number}: ${n.title}. ${n.description.slice(0, 350)}`).join("\n\n")}`)],
    "sort", { type: "object", required: ["different"], properties: { different: { type: "array", items: { type: "string" } } } }, 300,
  )
  return notices.filter((n) => !different.includes(n.number))
}

type Candidate = { notice: Notice; card: Card }
type Known = Map<Field, string | null>

function run(check: Check, card: Card, notice: Notice, known: Known): Result | "open" | "unreadable" {
  if (!known.has(check.field)) return "open"
  const value = known.get(check.field)
  if (!value) return "unclear"
  if (check.kind === "range") return inRange(value, check)
  const listed = (c: Check) => c.values.map((v) => (c.stem ?? "") + v)
  if (check.kind === "starts_with") {
    if (listed(check).some((v) => startsWith(value, v))) return "pass"
  } else {
    const best = (c: Check) => Math.max(0, ...listed(c).map((v) => textMatch(value, v)))
    const mine = best(check)
    if (mine) {
      // "Flip XT" must beat "Flip" when both are on the card; a tie means the label can't tell them apart
      const others = card.units.flatMap((u) => u.checks).filter((c) => c !== check && c.field === check.field && c.kind === "one_of" && listed(c).join() !== listed(check).join())
      const rival = Math.max(0, ...others.map(best))
      return rival > mine ? "fail" : rival === mine && mine < 100 ? "unclear" : "pass"
    }
  }
  if (listed(check).some((v) => nearMiss(value, v))) return "unclear"
  // The number is printed somewhere in the notice but the card did not list it: never call that outside
  const elsewhere = card.units.flatMap((u) => u.checks).some((c) => c.field === check.field && c.kind !== "range" && listed(c).some((v) => (c.kind === "one_of" ? textMatch(value, v) : startsWith(value, v))))
  if (!elsewhere && value.length >= 4 && notice.description.toLowerCase().includes(value.toLowerCase())) return "unclear"
  return "fail"
}

type State = { unit: Unit; results: (Result | "open")[]; status: Result | "open" }

function judge({ card, notice }: Candidate, known: Known): { status: Result | "open"; units: State[] } {
  const raw = card.units.map((u) => u.checks.map((c) => run(c, card, notice, known)))
  // A label that reads under one of the notice's formats is simply not in the other format
  const readable = new Set(card.units.flatMap((u, i) => u.checks.filter((_, j) => raw[i][j] !== "unreadable" && raw[i][j] !== "open").map((c) => c.field)))
  const units = card.units.map((unit, i) => {
    const results = raw[i].map((r, j) => (r !== "unreadable" ? r : readable.has(unit.checks[j].field) ? "fail" : "unclear")) as State["results"]
    const status = results.includes("fail") ? "fail"
      : results.includes("open") ? "open"
      : results.includes("unclear") || unit.incomplete || !unit.checks.length ? "unclear" : "pass"
    return { unit, results, status } as State
  })
  const has = (s: string) => units.some((u) => u.status === s)
  const status = has("pass") ? (card.makerDecides ? "unclear" : "pass") : has("open") ? "open" : has("unclear") || !units.length ? "unclear" : "fail"
  return { status, units }
}

/** Try every value the notices name for each field and take the field that leaves the fewest versions standing. */
export function bestQuestion(candidates: Candidate[], known: Known): Field | null {
  const alive = (k: Known) => candidates.reduce((sum, c) => sum + judge(c, k).units.filter((u) => u.status !== "fail").length, 0)
  const open = candidates.flatMap((c) => judge(c, known).units.filter((u) => u.status === "open"))
  const fields = [...new Set(open.flatMap((s) => s.unit.checks.filter((_, i) => s.results[i] === "open").map((c) => c.field)))]
  const settles: Field[] = ["lot", "serial", "date", "dial_year", "dial_month", "model", "name", "sku", "upc"]
  const scored = fields.map((field) => {
    const probes = [...new Set(open.flatMap((s) => s.unit.checks.filter((c) => c.field === field).flatMap((c) => (c.kind === "range" ? [c.from, c.to] : c.values.map((v) => (c.stem ?? "") + v))).filter((v) => v !== null)))]
    const left = probes.reduce((sum, p) => sum + alive(new Map(known).set(field, p)), 0) / probes.length
    return { field, left }
  })
  scored.sort((a, b) => a.left - b.left || settles.indexOf(a.field) - settles.indexOf(b.field))
  return scored[0]?.field ?? null
}

export async function next(says: string, answers: Answer[]): Promise<Step> {
  const item = await describe(says)
  const brandAnswer = answers.find((a) => a.field === "brand")
  const brand = brandAnswer ? brandAnswer.value : item.brand
  const query = [item.product, item.product, ...item.other_words, says, ...item.label.map((l) => l.value)].join(" ")
  const found = search(query, brand, 8)
  const none = (note: string): Step => ({ type: "done", verdict: "none", note, findings: [] })
  if (!found.length) return none(`No CPSC recall notice names ${brand ?? "this item"}. That is all this means: it is not a clearance.`)
  const kept = await sameKind(says, item.product, brand, found)
  if (!kept.length) return none(`No CPSC recall notice found for a ${brand ?? ""} ${item.product}. That is all this means: it is not a clearance.`.replace("  ", " "))
  const names = kept.map((n) => ({ number: n.number, title: n.title }))

  if (!brand && !brandAnswer)
    return {
      type: "ask", candidates: names,
      question: { field: "brand", text: "What brand name is on it?", where: "Look on the front, then on any label underneath or inside.", options: [], from: names.map((n) => n.number) },
    }

  const candidates = await Promise.all(kept.slice(0, 5).map(async (notice) => ({ notice, card: await readNotice(notice) })))
  const known: Known = new Map(item.label.map((l) => [l.field, l.value]))
  for (const a of answers) if (a.field !== "brand") known.set(a.field, a.value)
  const judged = candidates.map((c) => ({ ...c, ...judge(c, known) }))
  const matched = judged.some((j) => j.status === "pass")
  const field = matched || answers.length >= MAX_QUESTIONS ? null : bestQuestion(candidates, known)
  if (field) {
    const open = judged.filter((j) => j.units.some((u) => u.status === "open" && u.unit.checks.some((c, i) => c.field === field && u.results[i] === "open")))
    const checks = open.flatMap((j) => j.card.units.flatMap((u) => u.checks.filter((c) => c.field === field)))
    return {
      type: "ask", candidates: judged.filter((j) => j.status !== "fail").map((j) => ({ number: j.notice.number, title: j.notice.title })),
      question: {
        field, text: `What is the ${LABEL[field]}?`,
        where: open.flatMap((j) => j.card.where.filter((w) => w.field === field).map((w) => w.quote))[0] ?? null,
        options: field === "name" ? [...new Set(checks.flatMap((c) => c.values))] : [],
        from: open.map((j) => j.notice.number),
      },
    }
  }

  const findings: Finding[] = judged.map((j) => {
    const shown = j.units.find((u) => u.status === j.status) ?? j.units[0]
    const say = { pass: "fits", fail: "does not fit", unclear: "can't be settled", open: "was not read" }
    return {
      number: j.notice.number, title: j.notice.title, url: j.notice.url,
      verdict: j.status === "pass" ? "match" : j.status === "fail" ? "outside" : "unknown",
      reasons: [
        ...(shown?.unit.checks.map((c, i) => `${LABEL[c.field]} ${known.get(c.field) ?? "not found"} ${say[shown.results[i]]}`) ?? ["the notice gave no label check that could be verified"]),
        ...(j.card.makerDecides ? ["the notice says only the maker's own lookup can tell"] : []),
      ],
      quotes: [...new Set([...(shown?.unit.checks.map((c) => c.quote) ?? []), ...(j.card.makerDecides && j.card.makerDecides !== "unreadable" ? [j.card.makerDecides] : [])])],
    }
  })
  const verdict: Verdict = matched && (brand || known.get("model")) ? "match" : findings.every((f) => f.verdict === "outside") ? "outside" : "unknown"
  const note = { match: "Matches the notice.", outside: "Outside the range of every notice found for it. That is all this means: it is not a clearance.", unknown: "Can't tell. Set it aside." }[verdict]
  const order = { match: 0, unknown: 1, outside: 2 }
  return { type: "done", verdict, note, findings: findings.sort((a, b) => order[a.verdict] - order[b.verdict]) }
}
