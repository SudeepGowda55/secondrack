import { addNotices, SNAPSHOT } from "../src/core/notices.ts"
import { type ApiRecall, slim } from "../src/core/slim.ts"

const API = process.env.CPSC_API ?? "https://www.saferproducts.gov/RestWebServices/Recall"
const FRESH = 6 * 3_600_000
const RETRY = 5 * 60_000
export const cpsc = { up: null as boolean | null, at: 0, added: 0 }
let running: Promise<void> | null = null

/** Add notices published since the saved copy. When CPSC doesn't answer, the saved copy still works and the page says so. */
export function refresh(): Promise<void> {
  if (Date.now() - cpsc.at < (cpsc.up ? FRESH : RETRY)) return Promise.resolve()
  return (running ??= (async () => {
    try {
      const since = new Date(Date.parse(SNAPSHOT) - 7 * 86_400_000).toISOString().slice(0, 10)
      const r = await fetch(`${API}?format=json&RecallDateStart=${since}`, { signal: AbortSignal.timeout(6000) })
      if (!r.ok) throw new Error(`CPSC API ${r.status}`)
      cpsc.added = addNotices(((await r.json()) as ApiRecall[]).map(slim)) + cpsc.added
      cpsc.up = true
    } catch (e) {
      console.error("CPSC refresh failed:", String(e))
      cpsc.up = false
    }
    cpsc.at = Date.now()
    running = null
  })())
}
