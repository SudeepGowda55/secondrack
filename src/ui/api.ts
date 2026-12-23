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
    if (known) return Promise.resolve({ ...known.decision, limits: SAMPLE.limits, from: "stored", stopped: null, also: [] })
  }
  return call("step", { number, says, facts })
}

type Entry = { number: string; says: string; facts: Fact[]; item: string; by: string }
/** `tag` is what the volunteer already printed, so the shelf page can show it before the server has it. */
type Waiting = Entry & { tag: ShelfItem }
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

async function put({ number, says, facts, item, by }: Entry) {
  const saved = await call<{ code: string; item: ShelfItem }>("shelf", { number, says, facts, item, by, code: phone.code })
  phone.code = saved.code
  return saved
}
/** Put an item on the shelf, or hold it on this phone until the shelf answers. */
export async function setAside(entry: Entry, tag: ShelfItem) {
  try { return await put(entry) } catch (e) {
    if (!(e instanceof Failed) || (e.status !== 0 && e.status < 500)) throw e
    phone.waiting = [...phone.waiting, { ...entry, tag }]
    return null
  }
}
let sending: Promise<void> | null = null
/**
 * An item leaves this phone only once the shelf has it.
 * shortcut: a page closed between the save and the reply sends the item twice. Give each item an id with a unique index if shops see doubles.
 */
export const sendWaiting = () => (sending ??= (async () => {
  for (const w of navigator.onLine ? phone.waiting : []) {
    try { await put(w) } catch { continue }
    phone.waiting = phone.waiting.filter((o) => o.tag.id !== w.tag.id)
  }
})().finally(() => { sending = null }))
