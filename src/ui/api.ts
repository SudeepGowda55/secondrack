import samples from "../../data/samples.json"
import type { Decision, Fact } from "../core/decide.ts"
import type { Card, ShelfItem, StepReply } from "../shared.ts"

export class Failed extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** status 0 means the phone is offline or the server never answered. */
export async function call<T>(path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api/${path}`, {
      ...(body !== undefined && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(55_000),
    })
  } catch {
    throw new Failed(0, navigator.onLine ? "Secondrack isn't answering right now. Try again in a minute." : "This phone is offline.")
  }
  const data = await r.json().catch(() => null)
  if (!r.ok || !data) throw new Failed(r.status, data?.error ?? "Secondrack isn't answering right now. Try again in a minute.")
  return data as T
}

export const SAMPLE = samples as unknown as {
  at: string; notice: string; says: string; card: Card; question: Extract<StepReply, { question: unknown }>["question"]; limits: string
  answers: { facts: Fact[]; decision: Exclude<Decision, { ask: unknown }> }[]
}
export const isSample = (number: string, says: string) => number === SAMPLE.notice && says === SAMPLE.says

/** The practice stroller works with no signal: its answers came from real checks and ship with the page. */
export function step(number: string, says: string, facts: Fact[]): Promise<StepReply> {
  if (isSample(number, says)) {
    if (!facts.length) return Promise.resolve({ question: SAMPLE.question, from: "code" })
    const known = SAMPLE.answers.find((a) => a.facts.length === facts.length && a.facts.every((f, i) => f.field === facts[i].field && f.value === facts[i].value))
    if (known) return Promise.resolve({ ...known.decision, limits: SAMPLE.limits, from: "stored", stopped: null })
  }
  return call("step", { number, says, facts })
}

type Waiting = { number: string; says: string; facts: Fact[]; item: string; by: string }
const read = <T,>(key: string, other: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") as T } catch { return other } }
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} }

export const phone = {
  get code() { return read<string | null>("shelf", null) },
  set code(c) { write("shelf", c) },
  get by() { return read("by", "") },
  set by(b: string) { write("by", b) },
  get waiting() { return read<Waiting[]>("waiting", []) },
  set waiting(w) { write("waiting", w) },
  copy: (code: string) => read<{ at: string; items: ShelfItem[] } | null>(`copy-${code}`, null),
  keep: (code: string, items: ShelfItem[]) => write(`copy-${code}`, { at: new Date().toISOString(), items }),
}

/** Put an item on the shelf, or hold it on this phone until there is signal. */
export async function setAside(w: Waiting): Promise<{ code: string; item: ShelfItem } | null> {
  try {
    const saved = await call<{ code: string; item: ShelfItem }>("shelf", { ...w, code: phone.code })
    phone.code = saved.code
    return saved
  } catch (e) {
    if (!(e instanceof Failed) || (e.status !== 0 && e.status !== 503)) throw e
    phone.waiting = [...phone.waiting, w]
    return null
  }
}
export async function sendWaiting() {
  const all = phone.waiting
  if (!all.length || !navigator.onLine) return
  phone.waiting = []
  for (const w of all) await setAside(w).catch(() => {})
}
