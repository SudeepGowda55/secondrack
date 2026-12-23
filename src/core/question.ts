import type { Notice } from "./notices.ts"

export const FIELDS = {
  lot: "lot or batch number", serial: "serial number", date: "date code or date made", model: "model or item number", upc: "UPC number", name: "product name",
} as const
export type Field = keyof typeof FIELDS
export type Question = { field: Field; where: string | null; limits: string | null }

const NAMES: Record<Exclude<Field, "name">, RegExp> = {
  lot: /\b(lot|batch|tracking|run) ?(number|code|no\b|#)|\blots?\b|\bPO number|\bcodes? (on|within|in the range)\b/i,
  serial: /\bserial/i,
  date: /\bdate[- ]?(code|stamp|of manufacture|of production)|\b(manufactur\w*|production|made|produced) (dates?|on|between|from|in|before|after|during|prior|through)|\bdates? (between|of)|\bdate codes?\b|\bmanufactured\b/i,
  model: /\b(model|item|style|article|part|product) ?(numbers?|nos?\b|#|codes?)|\bidentification numbers?|\bmodels?\b|\bSKU|\bstyle\b/i,
  upc: /\bUPC/i,
}
const PLACE = /\b(printed|located|found|appears?|label\w*|sticker|stamped|engraved|embossed|molded|imprinted|etched|sewn|tag|hangtag|underside|bottom of|back of|inside)\b/i
const SHOWN = /\b(printed|located|found|appears?|stamped|engraved|embossed|molded|imprinted|etched|sewn|affixed)\b/i
const ON_ITEM = /\b(undersides?|bottom|back|rear|sides?|front|inside|interior|top|base|handle|door|(data|rating|name|metal)[- ]?plate|cord|plug|frame|sole|collar|waist\w*|seams?|label|sticker|hang ?tag|tag)\b/i
const MARK = /\b(numbers?|codes?|label|sticker|tag|plate|#)\b|[“"][^”"]*\d[^”"]*[”"]/i
const LIMIT = /\b(between|through|from|begin\w*|start\w*|end(s|ing)? (in|with)|only|before|after|prior|or (earlier|later)|ranging|range)\b|\d\s*(-|–|to)\s*\d/i

/** Sentences exactly as printed. "No. 5", "in. wide" and "St. Louis" don't end one. */
export const sentences = (text: string) => text.split(/(?<=[.!?:]["”’)]?)(?<!\b(?:No|Nos|in|approx|Inc|Co|Corp|Ltd|St|vs|U\.S|a\.m|p\.m)\.)\s+(?=["“‘(A-Z0-9])/)

/** Which label fact settles this notice, and the notice's own words for where it is printed. Plain code, no model. */
export function pickQuestion(notice: Notice, asked: Field[] = [], only?: Field): Question | null {
  const lines = sentences(notice.description)
  // "is printed on" beats a sentence that only happens to say "label"
  const place = (l: string[]) => l.find((x) => SHOWN.test(x)) ?? l.find((x) => PLACE.test(x)) ?? null
  // No sentence names the field: any sentence that puts a label or number somewhere on the item still says where to look
  const anywhere = lines.find((x) => SHOWN.test(x) && ON_ITEM.test(x) && MARK.test(x)) ?? null
  const scored = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((f) => !asked.includes(f) && (!only || f === only)).map((field) => {
    const named = lines.filter((l) => NAMES[field].test(l))
    const limits = named.filter((l) => LIMIT.test(l) && /\d/.test(l))
    // The nearest limit words to the field's own name beat a limit elsewhere in a long sentence
    const close = limits.filter((l) => new RegExp(`(?:${NAMES[field].source}).{0,60}?(?:${LIMIT.source})`, "i").test(l))
    const weight = { lot: 1.3, serial: 1.2, date: 1.25, model: 0.6, upc: 0.2 }[field]
    const score = (named.length ? 1 : 0) * weight + (limits.length ? 1 : 0) * weight + (close.length ? 1.5 : 0) * weight
    return { field, score, where: place(named) ?? anywhere, limits: close[0] ?? limits[0] ?? null }
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score)
  const best = scored[0]
  if (best) return { field: best.field, where: best.where, limits: best.limits }
  if (asked.length || only) return null
  return { field: "name", where: place(lines), limits: null }
}
