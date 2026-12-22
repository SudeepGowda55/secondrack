import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { ask, MODEL, user } from "./model.ts"
import { type Notice } from "./notices.ts"
import { type Range, rangeProblem } from "./compare.ts"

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

A unit is one product version with the checks that ALL must hold for it to be recalled. Make a separate unit when versions have different numbers, or when the notice joins alternatives with "or" or "and also". Include only checks the notice uses to say which items are included: names of the version, model, lot or batch, serial, date or date code, date dial, SKU, UPC. Leave out colours, sizes, materials and where it was sold. Leave out numbers that are only on the packaging or receipt when the item itself has its own mark.

field: name = product or version name. model = model or type or item number. lot = lot or batch number. serial = serial number. date = manufacture date or date code. dial_year and dial_month = the two hands of a moulded date dial.
kind:
- one_of: values lists every accepted value, copied exactly. Do not skip any.
- starts_with: values lists the accepted beginnings. If the notice gives a fixed first part and then a list, put the fixed part in stem.
- range: from and to are copied exactly from the notice. Use null for an open end ("or earlier", "on or after").
format, for ranges only:
- "number" for plain counting numbers.
- "date" for written dates such as "May 2019" or "3/1/2020".
- otherwise a pattern with one letter for each character of the code: Y year digit, M month digit, W week digit, D day digit (DDD is the day of the year), ? for any letter, and any fixed character as itself. Codes that hold a date must use a pattern, not "number". Example: a code 0725 that means year 07 week 25 is YYWW.
first: when only the first few characters count, how many. Otherwise null.
quote: one unbroken passage copied character for character from the notice that states this check. A range's from and to must both be inside its quote.

where: for each field, the unbroken passage that says where on the item it is printed.
maker_decides: only if the notice says that items passing these checks must still be looked up with the company to know, copy that passage. Otherwise null.`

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

/** Hold the model's reading against the notice. Whatever is not in the notice is thrown out and named. */
export function verify(draft: Draft, notice: Notice): Card {
  const text = `${notice.title}\n${notice.description}`
  const rejected: string[] = []
  const inText = (s: unknown) => typeof s === "string" && s.trim() !== "" && text.includes(s.trim())
  const units = (draft.units ?? []).map((u) => {
    const checks: Check[] = []
    let incomplete = false
    for (const c of u.checks ?? []) {
      const full: Check = {
        field: c.field!, kind: c.kind!, quote: (c.quote ?? "").trim(),
        values: (c.values ?? []).map((v) => v.trim()).filter(Boolean),
        stem: c.stem?.trim() || null, from: c.from?.trim() || null, to: c.to?.trim() || null,
        format: c.format?.trim() || "number", first: c.first || null,
      }
      const problem = !FIELDS.includes(full.field) ? `unknown field ${full.field}`
        : !inText(full.quote) ? `quote is not word for word in the notice: "${full.quote}"`
        : full.kind === "range"
          ? [full.from, full.to].some((x) => x && !full.quote.includes(x)) ? `from "${full.from}" or to "${full.to}" is not in its quote` : rangeProblem(full)
          : !full.values.length ? `no values for ${full.field}`
          : full.stem && !inText(full.stem) ? `"${full.stem}" is not in the notice`
          : full.values.filter((v) => !inText(v)).map((v) => `"${v}" is not in the notice`)[0] ?? null
      if (problem) {
        incomplete = true
        rejected.push(`${u.product}, ${full.field}: ${problem}`)
      } else checks.push(full)
    }
    return { product: u.product, checks, incomplete }
  })
  const maker = draft.maker_decides
  if (maker && !inText(maker)) rejected.push(`maker_decides is not word for word in the notice: "${maker}"`)
  return {
    units,
    where: (draft.where ?? []).filter((w) => inText(w.quote)).map((w) => ({ field: w.field, quote: w.quote.trim() })),
    makerDecides: maker && inText(maker) ? maker.trim() : maker ? "unreadable" : null,
    rejected,
  }
}

const memory = new Map<string, Promise<Card>>()
const DIR = process.env.CARD_DIR

/** Read a notice once. If the check throws something out, the model gets the reasons and one more try. */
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
  const file = DIR && `${DIR}/${notice.number}.${MODEL.replace(/\W/g, "_")}.json`
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"))
  const question = `Title: ${notice.title}\n\nNotice: ${notice.description.slice(0, 6000)}`
  let card = verify(await ask<Draft>(SYSTEM, [user(question)], "label_checks", SCHEMA, 3000), notice)
  if (card.rejected.length) {
    const again = verify(
      await ask<Draft>(SYSTEM, [user(`${question}\n\nAn earlier reading was refused by a checker for these reasons:\n- ${card.rejected.join("\n- ")}\nRead the notice again and avoid them.`)], "label_checks", SCHEMA, 3000),
      notice,
    )
    if (again.rejected.length <= card.rejected.length) card = again
  }
  if (file) {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(file, JSON.stringify(card, null, 1))
  }
  return card
}
