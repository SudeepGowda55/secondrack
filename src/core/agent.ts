import { type Card, type Check, type Field, FIELDS, pointAt, readNotice, type Unit } from "./card.ts"
import { byStatedFormat, inRange, inShorthand, nearMiss, type Result, sameDate, startsWith, textMatch } from "./compare.ts"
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

type Candidate = { notice: Notice; card: Card }
type Known = Map<Field, string | null>

function run(check: Check, card: Card, notice: Notice, known: Known): Result | "open" | "unreadable" {
  if (!known.has(check.field)) return "open"
  const value = known.get(check.field)
  if (!value) return "unclear"
  if (check.kind === "range") return inRange(check.format === "date" ? byStatedFormat(value, notice.description) : value, check)
  const listed = (c: Check) => c.values.map((v) => (c.stem ?? "") + v)
  if (check.kind === "starts_with") {
    if (listed(check).some((v) => startsWith(value, v))) return "pass"
  } else {
    const best = (c: Check) => Math.max(0, ...listed(c).map((v) => textMatch(value, v) || (["date", "dial_year", "dial_month"].includes(c.field) && sameDate(value, v, c.field as "date") ? 100 : 0) || (c.field === "name" ? textMatch(v, value) - 0.5 : 0)))
    const mine = best(check)
    if (mine > 0) {
      // "Flip XT" must beat "Flip" when both are on the card; a tie means the label can't tell them apart
      const others = card.units.flatMap((u) => u.checks).filter((c) => c !== check && c.field === check.field && c.kind === "one_of" && listed(c).join() !== listed(check).join())
      const rival = Math.max(0, ...others.map(best))
      return rival > mine ? "fail" : rival === mine && mine < 100 ? "unclear" : "pass"
    }
  }
  // Listed for another version on the same notice: a clear no for this one
  if (card.units.flatMap((u) => u.checks).some((c) => c.field === check.field && c.kind !== "range" && listed(c).some((v) => (c.kind === "one_of" ? textMatch(value, v) : startsWith(value, v))))) return "fail"
  if (listed(check).some((v) => inShorthand(value, v))) return "unclear"
  // A likely misread, or a number the notice prints but the card missed: never call that outside
  if (listed(check).some((v) => nearMiss(value, v))) return "unclear"
  const stems = card.units.flatMap((u) => u.checks).filter((c) => c.field === check.field && c.stem).map((c) => c.stem!)
  const printed = [value, ...stems.filter((s) => value.startsWith(s)).map((s) => value.slice(s.length))]
  return printed.some((v) => v.length >= 4 && notice.description.toLowerCase().includes(v.toLowerCase())) ? "unclear" : "fail"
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

type Judged = Candidate & ReturnType<typeof judge>

function question(field: Field, judged: Judged[]): Step {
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

export async function next(says: string, answers: Answer[]): Promise<Step> {
  const item = await describe(says)
  const brandAnswer = answers.find((a) => a.field === "brand")
  const brand = brandAnswer ? brandAnswer.value : item.brand
  const said = [...item.label.map((l) => l.value), ...(brand ? [] : answers.map((a) => a.value ?? ""))]
  const found = search([says, ...item.other_words, ...said].join(" "), item.product, brand, 8)
  const none = (note: string): Step => ({ type: "done", verdict: "none", note, findings: [] })
  if (!found.length) return none(`No CPSC recall notice names ${brand ?? "this item"}. That is all this means: it is not a clearance.`)
  const names = found.map((n) => ({ number: n.number, title: n.title }))

  if (!brand && !brandAnswer)
    return {
      type: "ask", candidates: names,
      question: { field: "brand", text: "What brand name is on it?", where: "Look on the front, then on any label underneath or inside.", options: [], from: names.map((n) => n.number) },
    }

  const candidates = await Promise.all(found.slice(0, 5).map(async (notice) => ({ notice, card: await readNotice(notice) })))
  // When notices cover different products, a notice that gives no name or model must still ask which one it is
  const products = new Set(candidates.flatMap((c) => c.card.units.map((u) => u.product)))
  if (products.size > 1)
    for (const c of candidates)
      c.card = { ...c.card, units: c.card.units.map((u) => (u.checks.some((k) => k.field === "name" || k.field === "model") || !`${c.notice.title} ${c.notice.description}`.includes(u.product) ? u
        : { ...u, checks: [{ field: "name", kind: "one_of", values: [u.product], stem: null, from: null, to: null, format: "text", first: null, quote: u.product }, ...u.checks] })) }
  const known: Known = new Map(item.label.map((l) => [l.field, l.value]))
  for (const a of answers) if (a.field !== "brand") known.set(a.field, a.value)
  const settle = (c: Candidate) => ({ ...c, ...judge(c, known) })
  const asking = answers.length < MAX_QUESTIONS
  // The cards choose what to ask. They don't decide.
  const early = candidates.map(settle)
  const field = asking && !early.some((j) => j.status === "pass") ? bestQuestion(candidates, known) : null
  if (field) return question(field, early)

  // Now the reasoning model points at this item's row in each notice, and the same code compares again
  const facts = [...known].map(([f, v]) => `${LABEL[f]}: ${v ?? "not found on the item"}`).join("; ")
  const labelled = `${brand ? `${brand}. ` : ""}${says} ${facts}`
  const read = await Promise.all(early.map(async (e, i) => {
    // shortcut: only the three best notices get the second reading, raise it if recall-heavy brands need more
    if (i > 2) return e
    const card = await pointAt(labelled, e.notice).catch(() => null)
    if (card && !card.units[0].checks.length && !card.units[0].incomplete) return null // a different product
    if (!card) return e.status === "fail" ? e : { ...e, status: "unclear" as const }
    return settle({ notice: e.notice, card: { ...card, where: e.card.where } })
  }))
  const missed = asking ? bestQuestion(read.filter((r) => r !== null), known) : null
  if (missed) return question(missed, read.filter((r) => r !== null))
  const judged = read.flatMap((r, i) => {
    if (!r) return []
    // Two readings of one notice that disagree firmly settle nothing
    const before = early[i].status
    return [(r.status === "pass" && before === "fail") || (r.status === "fail" && before === "pass") ? { ...r, status: "unclear" as const } : r]
  })
  if (!judged.length) return { type: "done", verdict: "unknown", note: "Can't tell. Set it aside.", findings: early.map((e) => ({ number: e.notice.number, title: e.notice.title, url: e.notice.url, verdict: "unknown", reasons: ["no passage about this item could be verified"], quotes: [] })) }
  const matched = judged.some((j) => j.status === "pass")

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
