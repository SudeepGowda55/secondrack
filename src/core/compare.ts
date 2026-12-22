// Everything here is plain code: the model never decides whether a number is in range.
export type Result = "pass" | "fail" | "unclear"
type Span = [number, number]

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000
const fullYear = (y: string) => (y.length === 4 ? +y : +y > 60 ? 1900 + +y : 2000 + +y)

function span(y: number, m?: number, d?: number): Span | null {
  if (y < 1950 || y > 2050) return null
  if (m === undefined) return [day(y, 1, 1), day(y, 12, 31)]
  if (m < 1 || m > 12) return null
  if (d === undefined) return [day(y, m, 1), day(y, m + 1, 0)]
  return d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? [day(y, m, d), day(y, m, d)] : null
}

/** A written date as the span of days it could mean, or null. */
export function readDate(raw: string): Span | null {
  const s = raw.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1")
  const month = (w: string) => MONTHS.indexOf(w.slice(0, 3)) + 1
  let m
  if ((m = s.match(/^(\d{4})[/.-](\d{1,2})(?:[/.-](\d{1,2}))?$/))) return span(+m[1], +m[2], m[3] ? +m[3] : undefined)
  if ((m = s.match(/^(\d{1,2})[/.-](\d{4})$/))) return span(+m[2], +m[1])
  if ((m = s.match(/^([a-z]{3,9})\.?[\s/.-]*(\d{4}|\d{2})$/)) && month(m[1])) return span(fullYear(m[2]), month(m[1]))
  if ((m = s.match(/^([a-z]{3,9})\.?[\s/.-]*(\d{1,2})[\s,/.-]+(\d{4}|\d{2})$/)) && month(m[1])) return span(fullYear(m[3]), month(m[1]), +m[2])
  if ((m = s.match(/^(\d{1,2})[\s/.-]*([a-z]{3,9})\.?[\s,/.-]*(\d{4}|\d{2})$/)) && month(m[2])) return span(fullYear(m[3]), month(m[2]), +m[1])
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/))) {
    // 03/04/2022 can be March or April: keep both readings
    const both = [span(fullYear(m[3]), +m[1], +m[2]), span(fullYear(m[3]), +m[2], +m[1])].filter((x) => x !== null)
    return both.length ? [Math.min(...both.map((b) => b[0])), Math.max(...both.map((b) => b[1]))] : null
  }
  if ((m = s.match(/^(\d{4})$/))) return span(+m[1])
  return null
}

/** Read a code such as 16919 by a pattern such as DDDYY. Y M W D are digits, ? and X are any character. */
export function readPattern(raw: string, pattern: string): Span | null {
  const s = raw.trim().toUpperCase()
  const p = pattern.trim().toUpperCase()
  if (s.length !== p.length) return null
  const got = { Y: "", M: "", W: "", D: "" }
  for (let i = 0; i < p.length; i++) {
    const k = p[i]
    if (k in got) {
      if (!/\d/.test(s[i])) return null
      got[k as keyof typeof got] += s[i]
    } else if (k !== "?" && k !== "X" && k !== s[i]) return null
  }
  if (got.Y.length !== 2 && got.Y.length !== 4) return null
  const y = fullYear(got.Y)
  if (got.W) return +got.W >= 1 && +got.W <= 53 ? [day(y, 1, 1) + (+got.W - 1) * 7, day(y, 1, 1) + +got.W * 7 - 1] : null
  if (got.D.length === 3) return +got.D >= 1 && +got.D <= 366 ? [day(y, 1, 1) + +got.D - 1, day(y, 1, 1) + +got.D - 1] : null
  if (!got.M && got.D) return null
  return span(y, got.M ? +got.M : undefined, got.D ? +got.D : undefined)
}

const PATTERNS = ["YYWW", "WWYY", "MMYY", "YYMM", "0MMYY", "DDDYY", "YYDDD", "YY-WW", "YY/WW", "WW-YY", "WW/YY", "MM-YY", "MM/YY", "YY-MM", "YY/MM", "YY?WW", "YY?MM", "MMDDYY", "DDMMYY", "YYMMDD", "YYYYMM", "MMYYYY", "YYYYWW", "YYYYMMDD", "MMDDYYYY"]
const DATE_TEXT = new RegExp(`(?:${MONTHS.join("|")})[a-z]*\\.?\\s*(?:\\d{1,2},?\\s+)?\\d{4}|\\d{4}[/.-]\\d{1,2}(?:[/.-]\\d{1,2})?|\\d{1,2}[/.-](?:\\d{1,2}[/.-])?\\d{2,4}|\\d{1,2}-(?:${MONTHS.join("|")})[a-z]*-\\d{2,4}`, "gi")
export const datesIn = (text: string) => text.match(DATE_TEXT) ?? []

const lettersOf = (p: string) => p.replace(/[^A-Z?]/gi, "").toUpperCase()

/**
 * Which date pattern a code range follows. Notices often spell out an example ("16919 represents June 18, 2019"),
 * so a pattern whose reading of both ends agrees with a date written in the notice wins over the model's guess.
 */
export function settleFormat(r: Range, notice: string): Range {
  if (r.format === "date") return r
  if ([r.from, r.to].every((x) => x === null || readDate(x)) && rangeProblem(r)) return { ...r, format: "date" }
  if (!r.from || !r.to) {
    // Same letters, only the dash or slash was left out: YYWW for 14-18
    const near = rangeProblem(r) && PATTERNS.find((p) => lettersOf(p) === lettersOf(r.format) && !rangeProblem({ ...r, format: p }))
    return near ? { ...r, format: near } : r
  }
  const spelled = datesIn(notice).filter((d) => /[a-z]/i.test(d)).map(readDate).filter((x) => x !== null)
  const works = PATTERNS.filter((p) => !rangeProblem({ ...r, format: p }))
  const agrees = works.filter((p) => [r.from!, r.to!].every((x) => {
    const v = readPattern(x, p)!
    return spelled.some((s) => s[0] <= v[0] && v[1] <= s[1])
  }))
  if (agrees.length) return agrees.includes(r.format) ? r : { ...r, format: agrees[0] }
  if (!rangeProblem(r)) return r
  if (works.length === 1) return { ...r, format: works[0] }
  const plain = { ...r, format: "number" }
  return !works.length && !rangeProblem(plain) ? plain : r
}

const digits = (s: string) => s.replace(/\D/g, "")
const tidy = (s: string) => s.toUpperCase().replace(/\s/g, "")
const shape = (s: string) => s.replace(/\d/g, "0")

export type Range = { from: string | null; to: string | null; format: string; first: number | null; below?: boolean }

function readAs(raw: string, r: Range): Span | null {
  if (r.format === "date") return readDate(raw)
  if (r.format !== "number") return readPattern(r.first ? tidy(raw).slice(0, r.first) : raw, r.format)
  const n = digits(r.first ? tidy(raw).slice(0, r.first) : raw)
  return n ? [+n, +n] : null
}

/** "YA325*****" only fixes the first five characters. */
export function settleLength(r: Range): Range {
  const open = [r.from, r.to].map((x) => x?.match(/^(.+?)[*#]{2,}$/)?.[1])
  return open[0] && open[1] && open[0].length === open[1].length ? { ...r, first: tidy(open[0]).length } : r
}

/** Why a range taken from a notice can't be used, or null when it reads correctly. */
export function rangeProblem(r: Range): string | null {
  const from = r.from === null ? null : readAs(r.from, r)
  const to = r.to === null ? null : readAs(r.to, r)
  if (r.from === null && r.to === null) return "a range needs from or to"
  if (r.from !== null && !from) return `"${r.from}" does not read as format ${r.format}`
  if (r.to !== null && !to) return `"${r.to}" does not read as format ${r.format}`
  if (from && to && from[0] > to[1]) return `read as format ${r.format}, "${r.from}" comes after "${r.to}", so the format is wrong`
  return null
}

export function inRange(value: string, r: Range): Result | "unreadable" {
  if (r.format === "number") {
    // Letters must sit in the same places: K210JN is compared with K196JN, never with L001JN
    const cut = (s: string) => (r.first ? tidy(s).slice(0, r.first) : tidy(s))
    const ends = [r.from, r.to].filter((x) => x !== null).map(cut)
    const v = cut(value)
    if (!ends.some((e) => shape(e) === shape(v))) return ends.some((e) => e.length === v.length && /[A-Z]/.test(e) && /\d/.test(v)) ? "fail" : "unreadable"
  }
  const v = readAs(value, r)
  if (!v) return "unreadable"
  const low = r.from === null ? -Infinity : readAs(r.from, r)![0]
  const high = r.to === null ? Infinity : r.below ? readAs(r.to, r)![0] - 1 : readAs(r.to, r)![1]
  if (v[0] >= low && v[1] <= high) return "pass"
  if (v[1] < low || v[0] > high) return "fail"
  return "unclear"
}

const tokens = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f®™]/g, "").split(/[\s,;()"]+/).map((t) => t.replace(/[^a-z0-9]/g, "").replace(/(?<=[a-z]{3})s$/, "")).filter(Boolean)
const squash = (s: string) => tokens(s).join("")

/** How well a label matches one listed value: 0 no, higher is closer. */
export function textMatch(value: string, listed: string): number {
  const both = listed.match(/^(.+?)\s*\((.+)\)$/)
  if (both) return Math.max(textMatch(value, both[1]), textMatch(value, both[2]))
  const a = tokens(value)
  const b = tokens(listed)
  if (!a.length || !b.length) return 0
  if (a.join("") === b.join("")) return 100
  return b.every((t) => a.includes(t)) ? b.length : 0
}

/** "11000001-5" is short for 11000001 to 11000005. It may also be one odd code, so a hit is only ever a doubt. */
export function inShorthand(value: string, listed: string): boolean {
  const m = listed.trim().match(/^(\d{4,})-(\d+)$/)
  if (!m || m[2].length >= m[1].length || !/^\d+$/.test(value.trim())) return false
  const end = m[1].slice(0, -m[2].length) + m[2]
  return +end > +m[1] && +value >= +m[1] && +value <= +end
}

/** Rewrite a label date by the format the notice says the label uses, such as DD-MM-YY. */
export function byStatedFormat(value: string, notice: string): string {
  const format = notice.match(/\b(?:YYYY|YY|MM|DD)(?:[-/.](?:YYYY|YY|MM|DD)){1,2}\b/)?.[0]
  const read = format && readPattern(value, format)
  return read ? new Date(read[0] * 86_400_000).toISOString().slice(0, format.includes("DD") ? 10 : 7) : value
}

/** "24", "2024" and "April", "4", "04" mean the same on a date dial or in a date code. */
export function sameDate(value: string, listed: string, part: "date" | "dial_year" | "dial_month"): boolean {
  if (part === "date") {
    const [a, b] = [readDate(value), readDate(listed)]
    return !!a && !!b && a[0] >= b[0] && a[1] <= b[1]
  }
  const read = (s: string) => part === "dial_year" ? digits(s).slice(-2) : String(MONTHS.indexOf(s.trim().slice(0, 3).toLowerCase()) + 1 || +digits(s) || "")
  return !!read(value) && read(value) === read(listed)
}

/** Nearly the same characters, so probably a misread rather than a different product. */
export function nearMiss(value: string, listed: string): boolean {
  const swap = (s: string) => squash(s).replace(/o/g, "0").replace(/[il]/g, "1").replace(/s/g, "5").replace(/b/g, "8")
  const a = swap(value)
  const b = swap(listed)
  if (a === b) return true
  return Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a))
}

export const startsWith = (value: string, listed: string) => squash(value).startsWith(squash(listed))
