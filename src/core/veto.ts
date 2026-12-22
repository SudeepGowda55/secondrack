import type { Field } from "./question.ts"

// Code never gives the verdict. It reads what it safely can and objects when the model's answer doesn't fit.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const month = (w: string) => MONTHS.indexOf(w.slice(0, 3).toLowerCase()) + 1
type Span = [number, number]
const span = (y: number, m: number, d?: number): Span | null =>
  m < 1 || m > 12 || y < 1950 || y > 2050 ? null : d ? [Date.UTC(y, m - 1, d), Date.UTC(y, m - 1, d)] : [Date.UTC(y, m - 1, 1), Date.UTC(y, m, 0)]

/** Only dates that can be read one way. 03/04/2022 is left alone. */
export function readDate(raw: string): Span | null {
  const s = raw.trim().replace(/(\d)(st|nd|rd|th)\b/gi, "$1")
  let m
  if ((m = s.match(/^([a-z]{3,9})\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})$/i)) && month(m[1])) return span(+m[3], month(m[1]), m[2] ? +m[2] : undefined)
  if ((m = s.match(/^(\d{4})[/.-](\d{1,2})(?:[/.-](\d{1,2}))?$/))) return span(+m[1], +m[2], m[3] ? +m[3] : undefined)
  if ((m = s.match(/^(\d{1,2})[/.-](\d{4})$/))) return span(+m[2], +m[1])
  return null
}

const DATE = String.raw`(?:[A-Z][a-z]{2,8}\.? (?:\d{1,2}, )?\d{4}|\d{4}[/.-]\d{1,2}(?:[/.-]\d{1,2})?|\d{1,2}[/.-]\d{4})`
const shape = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/\d/g, "9")
const bare = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "")
const looksLike = (s: string) => bare(s).replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8")

/** Where the value sits by the passage's own ranges and lists: "in", "out", or null when code can't tell. */
export function readPassage(field: Field, value: string, passage: string): "in" | "out" | null {
  if (field === "date") {
    const v = readDate(value)
    if (!v) return null
    const range = passage.match(new RegExp(`(${DATE})\\s*(?:and|through|to|until|-|–)\\s*(${DATE})`))
    const [from, to] = range ? [readDate(range[1]), readDate(range[2])] : [null, null]
    if (from && to) return v[0] >= from[0] && v[1] <= to[1] ? "in" : v[1] < from[0] || v[0] > to[1] ? "out" : null
    return null
  }
  if (field === "name") return null
  const ranges = [...passage.matchAll(/\b([A-Z]{0,4}\d{3,}[A-Z]{0,3})\b\s*(?:and|through|to|-|–)\s*\b([A-Z]{0,4}\d{3,}[A-Z]{0,3})\b/gi)]
    .filter((r) => shape(r[1]) === shape(r[2]) && bare(r[1]) < bare(r[2]) && shape(r[1]) === shape(value))
  const listed = (passage.match(/[A-Z0-9][A-Z0-9_./-]*[A-Z0-9]/gi) ?? []).some((t) => bare(t) === bare(value))
  if (listed || ranges.some((r) => bare(value) >= bare(r[1]) && bare(value) <= bare(r[2]))) return "in"
  return ranges.length ? "out" : null
}

/** One mistaken character away from a printed code, the kind eyes mix up: O and 0, S and 5, B and 8. */
export function misread(value: string, text: string): string | null {
  return (text.match(/[A-Z0-9][A-Z0-9_.-]*[A-Z0-9]/gi) ?? []).find((t) => t.length > 3 && /\d/.test(t) && bare(t) !== bare(value) && looksLike(t) === looksLike(value)) ?? null
}
