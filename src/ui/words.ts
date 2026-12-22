import type { Fact } from "../core/decide.ts"
import { FIELDS, type Field } from "../core/question.ts"
import type { Card, Result } from "../shared.ts"

// Every verdict sentence lives here. The model never writes to the screen: it can only point at a passage of the notice.
export const VERDICT = {
  match: { title: "It matches the recall.", line: "Keep it off the shop floor. Set it aside." },
  unknown: { title: "Can't tell. Set it aside.", line: "Nothing here settles it, so it shouldn't go out yet." },
  outside: { title: "Outside this notice's range.", line: "That is all this means. It is not a clearance: another notice may cover the item, and one may come later." },
  none: { title: "No recall notice found.", line: "That is all this means. It is not a clearance." },
}
export const STOPPED = {
  life: "This free demo has used up its automatic checks. Compare the label with the notice's own words:",
  day: "Today's automatic checks are used up. Compare the label with the notice's own words:",
  person: "You have used today's automatic checks. Compare the label with the notice's own words:",
  down: "The automatic check isn't answering. Compare the label with the notice's own words:",
}
export const ASK: Record<Field, string> = {
  lot: "What's the lot or batch number?", serial: "What's the serial number?", date: "What's the date or date code?",
  model: "What's the model number?", upc: "What's the UPC number?", name: "What name is printed on it?",
}
export const EXAMPLE: Record<Field, string> = { lot: "20115", serial: "N005249", date: "05/2019 or 1905", model: "HOH3000", upc: "0 12345 67890 5", name: "Tender Vibes" }
export const ELSEWHERE = "The notice doesn't say where to look. Try underneath, inside the battery door, on the cord tag and on any sewn-in label."
export const LABEL = FIELDS
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export const factLine = (f: Fact) => `${cap(FIELDS[f.field])}: ${f.value ?? "not found"}`
export const HOW = (r: Result) => (r.stopped ? null : r.from === "stored" ? "Answer kept from an earlier check of the same label." : r.from === "model" ? "Checked just now." : "No number to compare, so nothing was sent to a model.")
export const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
export const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
export const noticeNumber = (c: Card | null, n: string) => `CPSC recall ${c?.number ?? n}`
