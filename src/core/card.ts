import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { ask, MODEL, READER, user } from "./model.ts"
import { type Notice } from "./notices.ts"
import { datesIn, type Range, rangeProblem, readDate, settleFormat, settleLength } from "./compare.ts"

export const FIELDS = ["name", "model", "lot", "serial", "date", "dial_year", "dial_month", "sku", "upc"] as const
export type Field = (typeof FIELDS)[number]

export type Check = Range & {
  field: Field
  kind: "one_of" | "starts_with" | "range"
  values: string[]
  stem: string | null
  quote: string
}
export type Unit = { product: string; checks: Check[]; incomplete: boolean }
export type Card = {
  units: Unit[]
  where: { field: Field; quote: string }[]
  makerDecides: string | null
  rejected: string[]
}

const SYSTEM = `You turn one product recall notice into a list of label checks. You only copy what the notice says. You never judge an item.

If the notice says what is printed on the item's label, use that wording for the values.
A unit is one product version. ALL checks in a unit must hold for an item to be recalled. ANY unit that holds is enough. So:
- Each version or model with its own numbers gets its own unit.
- "lot 10 to 20, and lot 35" is two units: one with the range, one with lot 35. Never put two checks of the same field in one unit.
- When a table lists numbers per model, make one unit per model with only that model's numbers.
Each unit has a name check when the notice names the version, a model check when it gives model numbers, and then its lot, serial or date check. Leave out colours, sizes, shops, and numbers found only on packaging or receipts.

field: name = product or version name. model = model, type or item number. lot = lot or batch number. serial = serial number. date = manufacture date or date code. dial_year and dial_month = the two arrows of a moulded date dial.
kind:
- one_of: values lists every accepted value, copied exactly. Do not skip any.
- starts_with: values lists accepted beginnings. If the notice gives a fixed first part and then a list, put the fixed part in stem.
- range: from and to are copied exactly as the notice writes them, never reworded. Use null for an open end ("or earlier", "on or after", "below"). If every number starts with the same fixed part given separately, put it in stem.
format, for ranges only:
- "number" for plain counting numbers.
- "date" for written dates such as "May 2019" or "3/1/2020".
- otherwise a pattern with one letter for each character of the code: Y year digit, M month digit, W week digit, D day digit (DDD is the day of the year), ? for any letter, and any fixed character as itself. A code that holds a date must use a pattern, not "number".
first: when only the first few characters of the number count, how many. Otherwise null.
quote: one unbroken passage copied character for character from the notice that states this check. A range's from and to must both be inside its quote.

where: for each field, the unbroken passage that says where on the item it is printed.
maker_decides: only if the notice says that items passing these checks must still be looked up with the company to know, copy that passage. Otherwise null.

Example notice: This recall involves Acme Breeze and Breeze Max fans. Breeze fans have a lot number between 1000 and 1999, or lot number 2500. Breeze Max fans have model numbers BM-1 or BM-2 and date codes 1903 through 2107 (YYWW). The lot number and date code are on a silver label under the base.
Example answer: {"units":[
{"product":"Breeze","checks":[{"field":"name","kind":"one_of","values":["Breeze"],"quote":"Acme Breeze and Breeze Max fans"},{"field":"lot","kind":"range","from":"1000","to":"1999","format":"number","quote":"Breeze fans have a lot number between 1000 and 1999"}]},
{"product":"Breeze","checks":[{"field":"name","kind":"one_of","values":["Breeze"],"quote":"Acme Breeze and Breeze Max fans"},{"field":"lot","kind":"one_of","values":["2500"],"quote":"or lot number 2500"}]},
{"product":"Breeze Max","checks":[{"field":"name","kind":"one_of","values":["Breeze Max"],"quote":"Acme Breeze and Breeze Max fans"},{"field":"model","kind":"one_of","values":["BM-1","BM-2"],"quote":"model numbers BM-1 or BM-2"},{"field":"date","kind":"range","from":"1903","to":"2107","format":"YYWW","quote":"date codes 1903 through 2107 (YYWW)"}]}],
"where":[{"field":"lot","quote":"The lot number and date code are on a silver label under the base."},{"field":"date","quote":"The lot number and date code are on a silver label under the base."}],"maker_decides":null}`

const SCHEMA = {
  type: "object",
  required: ["units", "where", "maker_decides"],
  properties: {
    units: {
      type: "array",
      items: {
        type: "object",
        required: ["product", "checks"],
        properties: {
          product: { type: "string" },
          checks: {
            type: "array",
            items: {
              type: "object",
              required: ["field", "kind", "quote"],
              properties: {
                field: { type: "string", enum: FIELDS },
                kind: { type: "string", enum: ["one_of", "starts_with", "range"] },
                values: { type: "array", items: { type: "string" } },
                stem: { type: ["string", "null"] },
                from: { type: ["string", "null"] },
                to: { type: ["string", "null"] },
                format: { type: ["string", "null"] },
                first: { type: ["integer", "null"] },
                quote: { type: "string" },
              },
            },
          },
        },
      },
    },
    where: {
      type: "array",
      items: { type: "object", required: ["field", "quote"], properties: { field: { type: "string", enum: FIELDS }, quote: { type: "string" } } },
    },
    maker_decides: { type: ["string", "null"] },
  },
}

type Draft = { units: { product: string; checks: Partial<Check>[] }[]; where: Card["where"]; maker_decides: string | null }

const EARLIER = /\b(or|and) (earlier|older|before|prior)\b|\b(before|prior to|older than|up to|below|under|less than)\b/i
// The notice says only some lots, serials or dates are included
const LIMITED = /\b(serial|lot|batch|date code|date codes|manufactur\w+)( numbers?| dates?| codes?)?[^.]{0,60}?(between|begin|starting|start with|following|through|prior|before|on or after|or earlier|\bfrom \w+ \d{4}|: ?\w*\d{4})|\bonly\b[^.]{0,80}\b(date code|serial|lot|batch|manufactured)/i
const BELOW = /\b(before|prior to|older than|below|under|less than)\W+$/i
const LATER = /\b(or|and) (later|after|newer)\b/i

/** Hold the model's reading against the notice. Whatever is not in the notice is thrown out and named. */
export function verify(draft: Draft, notice: Notice): Card {
  const text = `${notice.title}\n${notice.description}`
  const rejected: string[] = []
  const inText = (s: unknown) => typeof s === "string" && s.trim() !== "" && text.includes(s.trim())

  /** Cut the passage around these words out of the notice itself. */
  const cut = (parts: string[]) => {
    const at = notice.description.indexOf(parts[0])
    if (at < 0) return ""
    const last = parts.at(-1)!
    const end = notice.description.indexOf(last, at) + last.length
    if (end < at || end - at > 400) return ""
    const start = Math.max(notice.description.lastIndexOf(". ", at) + 2, notice.description.lastIndexOf(" ", at - 60) + 1, 0)
    const stop = notice.description.slice(end, end + 60).search(/\.(\s|$)/)
    return notice.description.slice(start, stop < 0 ? end : end + stop + 1).trim()
  }

  /** A date may be reworded by the model. Put back the notice's own words for the same day or month. */
  const original = (value: string | null, quote: string) => {
    if (!value || quote.includes(value)) return value
    const span = readDate(value)
    return datesIn(quote).find((d) => span && String(readDate(d)) === String(span)) ?? value
  }

  const read = (c: Partial<Check>): Check | string => {
    let quote = (c.quote ?? "").trim()
    if (!FIELDS.includes(c.field!)) return `unknown field ${c.field}`
    if (c.kind === "range") {
      if (!inText(quote)) quote = cut([c.from, c.to].filter((x) => !!x) as string[])
      if (!quote) return `quote is not word for word in the notice: "${c.quote}"`
      let from = original(c.from?.trim() || null, quote)
      let to = original(c.to?.trim() || null, quote)
      if ((from === to || !to) && EARLIER.test(quote)) [from, to] = [null, from ?? to]
      else if ((from === to || !from) && LATER.test(quote)) [from, to] = [from ?? to, null]
      if ([from, to].some((x) => x && !quote.includes(x))) return `from "${from}" or to "${to}" is not in its quote, copy them exactly`
      // "142AA followed by numbers below 0062239": compare whole serials
      const lead = c.stem?.trim()
      if (lead && inText(lead)) [from, to] = [from, to].map((x) => (x && !x.startsWith(lead) ? lead + x : x))
      const below = !!to && BELOW.test(quote.slice(0, quote.lastIndexOf(to.slice(lead && to.startsWith(lead) ? lead.length : 0))))
      const range = settleFormat(settleLength({ from, to, format: c.format?.trim() || "number", first: c.first || null, below }), notice.description)
      return rangeProblem(range) ?? { field: c.field!, kind: "range", quote, values: [], stem: null, ...range }
    }
    let stem = c.stem?.trim() || null
    if (stem && !c.values?.length) [c.values, stem] = [[stem], null]
    const values = (c.values ?? []).map((v) => v.trim()).filter(Boolean).map((v) => {
      if (inText(v)) return v
      const known = stem ?? (v.match(/^[A-Z]+0*/)?.[0] || null)
      if (!known || !v.startsWith(known) || !inText(known) || !inText(v.slice(known.length))) return v
      stem = known
      return v.slice(known.length)
    })
    if (!values.length) return `no values for ${c.field}`
    if (stem && !inText(stem)) return `"${stem}" is not in the notice`
    const missing = values.find((v) => !inText(v))
    if (missing) return `"${missing}" is not in the notice`
    if (!inText(quote)) quote = cut([values[0]])
    const field = c.field === "model" && /\bSKUs?\b/i.test(quote) && !/model/i.test(quote) ? "sku" : c.field!
    return { field, kind: c.kind!, quote, values, stem, from: null, to: null, format: "text", first: null }
  }

  const units: Unit[] = []
  for (const u of draft.units ?? []) {
    const byField = new Map<Field, Check[]>()
    let incomplete = false
    for (const c of u.checks ?? []) {
      const check = read(c)
      if (typeof check === "string") {
        incomplete = true
        rejected.push(`${u.product}, ${c.field}: ${check}`)
      } else byField.set(check.field, [...(byField.get(check.field) ?? []), check])
    }
    // "Starts with 142AA, then below 0062239" is one range on whole serials
    for (const [field, checks] of byField) {
      const lead = checks.find((c) => c.kind === "starts_with" && c.values.length === 1 && !c.stem)?.values[0]
      const range = checks.find((c) => c.kind === "range" && c.format === "number")
      if (lead && range && checks.length === 2) {
        const whole = (x: string | null) => (x && !x.startsWith(lead) ? lead + x : x)
        byField.set(field, [{ ...range, from: whole(range.from), to: whole(range.to) }])
      } else if (lead) {
        // "Begins with N00, followed by one of these": the beginning alone is not enough
        const lists = checks.filter((c) => c.kind === "one_of")
        if (lists.length) byField.set(field, lists.map((c) => (c.stem || c.values.every((v) => v.startsWith(lead)) ? c : { ...c, stem: lead })))
      }
    }
    // An item has one lot number, so two checks on the same field are alternatives, not both required
    let sets: Check[][] = [[]]
    for (const checks of byField.values()) sets = sets.flatMap((set) => checks.map((c) => [...set, c]))
    units.push(...sets.map((checks) => ({ product: u.product, checks, incomplete })))
  }
  // A unit that only sums up stricter units would let items through, so the stricter ones stand
  const values = (c: Check) => (c.kind === "range" ? [`${c.from}|${c.to}`] : c.values)
  const kept = units.filter((u) => {
    const stricter = units.filter((o) => o.checks.length > u.checks.length && u.checks.every((c) => o.checks.some((d) => d.field === c.field && values(d).every((v) => values(c).includes(v)))))
    return !u.checks.length || !u.checks.every((c) => values(c).every((v) => stricter.some((o) => o.checks.some((d) => d.field === c.field && values(d).includes(v)))))
  })
  if (LIMITED.test(notice.description))
    for (const u of kept)
      if (!u.incomplete && !u.checks.some((c) => !["name", "model"].includes(c.field))) {
        u.incomplete = true
        rejected.push(`${u.product}: the notice limits the recall by a number or date on the item, but this unit has no such check`)
      }
  // A bare web address is where to claim, not a statement that only the maker can tell
  const maker = /\s/.test(draft.maker_decides?.trim() ?? "") ? draft.maker_decides : null
  if (maker && !inText(maker)) rejected.push(`maker_decides is not word for word in the notice: "${maker}"`)
  return {
    units: kept,
    where: (draft.where ?? []).filter((w) => inText(w.quote)).map((w) => ({ field: w.field, quote: w.quote.trim() })),
    makerDecides: maker && inText(maker) ? maker.trim() : maker ? "unreadable" : null,
    rejected,
  }
}

type Claim = { product: string; checks: Partial<Check>[]; maker_decides: string | null }

const POINT = `You get one donated item and one recall notice. Copy out the tests that decide whether THIS item is included. If the notice is about a different kind of product, give no tests.
Use only the row or sentence for this item's version or model. Give every test the notice demands: name or model, then its lot, serial, or date. Leave out colours, sizes, shops and packaging.
If the item has no such row, give the closest one. Never say whether the item is recalled, and never change a number.
values: the accepted value, or the accepted beginning with kind starts_with. If a long list applies, give the listed value equal to the item's, or, if none is equal, the three closest.
from, to: the ends of a range, copied exactly as written. null for an open end.
format, for ranges: "number", "date" for written dates, or a pattern for a coded date, one letter per character: Y year, M month, W week, D day (DDD day of the year), ? any letter.
first: how many leading characters count, if not all.
quote: the unbroken passage from the notice, copied exactly, that holds these values.
maker_decides: copy the passage only if the notice says items that pass still can't be known without asking the company. Otherwise null.`

/**
 * With the label in hand, the reasoning model points at this item's row in each notice.
 * The same checks as for a card then run on what it copied, and code does the comparing.
 */
export async function pointAt(item: string, notice: Notice): Promise<Card> {
  const text = { type: ["string", "null"] }
  const claim = await ask<Claim>(
    POINT, [user(`Item: ${item}\n\nTitle: ${notice.title}\nNotice: ${notice.description.slice(0, 6000)}`)], "tests",
    {
      type: "object", required: ["product", "checks", "maker_decides"],
      properties: {
        product: { type: "string" }, maker_decides: text,
        checks: { type: "array", items: {
          type: "object", required: ["field", "kind", "quote"],
          properties: { field: { type: "string", enum: FIELDS }, kind: { type: "string", enum: ["one_of", "starts_with", "range"] }, values: { type: "array", items: { type: "string" } }, from: text, to: text, format: text, first: { type: ["integer", "null"] }, quote: { type: "string" } },
        } },
      },
    }, 4000, READER,
  )
  return verify({ units: [{ product: claim.product, checks: claim.checks }], where: [], maker_decides: claim.maker_decides }, notice)
}

const memory = new Map<string, Promise<Card>>()
const DIR = process.env.CARD_DIR

/** Read a notice once. The quick model goes first. If the checks refuse its card, a reasoning model reads again with the reasons. */
export function readNotice(notice: Notice): Promise<Card> {
  let card = memory.get(notice.number)
  if (!card) {
    card = read(notice)
    memory.set(notice.number, card)
    card.catch(() => memory.delete(notice.number))
  }
  return card
}

async function read(notice: Notice): Promise<Card> {
  const file = DIR && `${DIR}/${notice.number}.json`
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"))
  const question = `Title: ${notice.title}\n\nNotice: ${notice.description.slice(0, 6000)}`
  const first = await ask<Draft>(SYSTEM, [user(question)], "label_checks", SCHEMA, 3000, MODEL).catch(() => null)
  let card: Card = first ? verify(first, notice) : { units: [], where: [], makerDecides: null, rejected: ["the answer was not valid JSON"] }
  if (card.rejected.length) {
    const reasons = `${question}\n\nAn earlier reading was refused by a checker for these reasons:\n- ${card.rejected.slice(0, 6).join("\n- ")}\nRead the notice again and avoid them.`
    // If the second reader fails too, the first card stays and its gaps lead to "can't tell"
    const again = await ask<Draft>(SYSTEM, [user(reasons)], "label_checks", SCHEMA, 6000, READER).then((d) => verify(d, notice)).catch(() => null)
    if (again && again.rejected.length <= card.rejected.length) card = again
  }
  if (file) {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(file, JSON.stringify(card, null, 1))
  }
  return card
}
