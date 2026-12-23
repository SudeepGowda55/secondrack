import { createServer, type IncomingMessage } from "node:http"
import samples from "../data/samples.json" with { type: "json" }
import { decide, type Decision, type Fact } from "../src/core/decide.ts"
import { nextStep } from "../src/core/flow.ts"
import { alsoFor, brandsFor, countNotices, getNotice, LISTED, loadSnapshot, type Notice, search, SNAPSHOT } from "../src/core/notices.ts"
import { FIELDS, type Field, pickQuestion } from "../src/core/question.ts"
import type { Card, StepReply } from "../src/shared.ts"
import { cpsc, refresh } from "./cpsc.ts"
import { getShelf, isCode, putOnShelf, type Refusal, reserve, settle, storeDecision, storedDecision, takeOff, UNFINISHED, visitorOf } from "./store.ts"

loadSnapshot(new URL("../data/recalls.json.gz", import.meta.url))

class Bad extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "")

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  // JSON only, so another site's plain form can't post here
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new Bad(415, "Send JSON")
  let raw = ""
  for await (const chunk of req) if ((raw += chunk).length > 8000) throw new Bad(413, "Too long")
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === "object") return parsed
  } catch {}
  throw new Bad(400, "Not JSON")
}

function readFacts(v: unknown): Fact[] {
  if (!Array.isArray(v) || v.length > 3) throw new Bad(400, "Bad facts")
  const facts = v.map((f) => ({ field: f?.field as Field, value: f?.value === null ? null : text(f?.value, 60) || null }))
  if (facts.some((f) => !Object.hasOwn(FIELDS, f.field)) || new Set(facts.map((f) => f.field)).size < facts.length) throw new Bad(400, "Bad facts")
  return facts
}
function readNotice(v: unknown): Notice {
  const notice = getNotice(text(v, 12))
  if (!notice) throw new Bad(404, "No notice with that number")
  return notice
}
const card = (n: Notice): Card => ({ number: n.number, date: n.date, title: n.title, url: n.url, product: n.products[0] ?? n.title, image: n.image, hazard: n.hazard, remedy: n.remedy })

const same = (a: Fact[], b: Fact[]) => a.length === b.length && a.every((f, i) => f.field === b[i].field && f.value?.toUpperCase() === b[i].value?.toUpperCase())

const sampleFor = (notice: Notice, facts: Fact[]) => notice.number === samples.notice && (samples.answers as { facts: Fact[]; decision: Decision }[]).find((a) => same(a.facts, facts))

/** Stored answer, then a capped model call, then "compare it yourself". It never guesses. */
async function step(notice: Notice, says: string, facts: Fact[], visitor: string): Promise<StepReply> {
  let from: "code" | "stored" | "model" = "code"
  let stopped: Refusal | "down" | null = null
  const result = await nextStep(notice, facts, async (canAsk): Promise<Decision> => {
    const cannot: Decision = { verdict: "unknown", passage: null, fact: null, veto: null }
    const sample = sampleFor(notice, facts)
    from = "stored"
    if (sample) return sample.decision
    let id: number
    try {
      const stored = await storedDecision(notice.number, facts)
      if (stored) return stored
      const slot = await reserve(visitor)
      if (!slot.id) { stopped = slot.refused ?? "down"; return cannot }
      id = slot.id
    } catch (e) {
      // No ledger, no spending
      console.error("store failed:", String(e))
      stopped = "down"
      return cannot
    }
    from = "model"
    try {
      const { decision, cost } = await decide(notice, facts, canAsk)
      await settle(id, cost).catch((e) => console.error("settle failed:", String(e)))
      await storeDecision(notice.number, facts, decision).catch((e) => console.error("store failed:", String(e)))
      return decision
    } catch (e) {
      console.error("model failed:", String(e))
      const cost = (e as { cost?: number }).cost
      const unfinished = { ...cannot, veto: UNFINISHED }
      // A cost means the model ran and gave no answer. A timeout or refusal has none, and may work next time.
      if (cost) await Promise.all([settle(id, cost), storeDecision(notice.number, facts, unfinished)]).catch((e) => console.error("store failed:", String(e)))
      return unfinished
    }
  })
  if ("question" in result) return { question: result.question, from }
  const limits = pickQuestion(notice)?.limits ?? null
  const also = result.verdict === "outside" ? alsoFor(says, notice, facts.flatMap((f) => (f.value && f.field !== "date" && f.field !== "name" ? [f.value] : []))) : []
  return { ...result, limits, from, stopped, also }
}

async function route(req: IncomingMessage): Promise<unknown> {
  const url = new URL(req.url ?? "/", "http://x")
  // On Amplify the caller is the fourth address from the end; anything before it was sent by the caller and can be made up
  const visitor = visitorOf(String(req.headers["x-forwarded-for"] ?? "").split(",").at(-4)?.trim() || String(req.socket.remoteAddress))
  const at = `${req.method} ${url.pathname.replace(/\/$/, "")}`
  if (at === "GET /api/status") {
    await refresh()
    return { notices: countNotices(), snapshot: SNAPSHOT, up: cpsc.up, added: cpsc.added }
  }
  if (at === "GET /api/brands") return { brands: brandsFor(text(url.searchParams.get("kind"), 20)) }
  if (at === "GET /api/search") {
    const q = text(url.searchParams.get("q"), 200)
    if (q.length < 2) throw new Bad(400, "Say what the item is")
    await refresh()
    return { cards: search(q, LISTED).map(card), up: cpsc.up, snapshot: SNAPSHOT }
  }
  if (at === "POST /api/step") {
    const b = await body(req)
    return step(readNotice(b.number), text(b.says, 300), readFacts(b.facts), visitor)
  }
  if (at === "GET /api/shelf") {
    const code = url.searchParams.get("code")
    const items = isCode(code) ? await getShelf(code) : null
    if (!items) throw new Bad(404, "No shelf with that link")
    return { items: items.map((i) => ({ ...i, notice: getNotice(i.number) ? card(getNotice(i.number)!) : null })) }
  }
  if (at === "POST /api/shelf") {
    const b = await body(req)
    const notice = readNotice(b.number)
    const says = text(b.says, 300)
    const facts = readFacts(b.facts)
    // The reason on the tag comes from the server's own answer, never from what the browser claims
    const answer = facts.length ? await stored(notice, facts) : null
    if (answer?.verdict === "outside") throw new Bad(409, "This notice does not cover the item")
    const saved = await putOnShelf(isCode(b.code) ? b.code : null, visitor, {
      item: text(b.item, 120) || notice.products[0]?.slice(0, 120) || notice.title.slice(0, 120), number: notice.number,
      verdict: answer?.verdict ?? "unchecked", field: answer?.fact?.field ?? null, value: answer?.fact?.value ?? null, passage: answer?.passage ?? null, put_by: text(b.by, 40) || null,
    })
    if (!saved) throw new Bad(429, "That's a full day's shelf. Try again tomorrow.")
    return { code: saved.code, item: { ...saved.item, notice: card(notice) } }
  }
  if (at === "POST /api/shelf/done") {
    const b = await body(req)
    if (!isCode(b.code) || !Number.isSafeInteger(b.id) || !["maker", "binned", "cleared"].includes(String(b.outcome))) throw new Bad(400, "Bad request")
    const [item] = await takeOff(b.code, b.id as number, String(b.outcome), text(b.by, 40) || null)
    if (!item) throw new Bad(404, "No such item")
    return { item }
  }
  throw new Bad(404, "Nothing here")
}

/** The answer already given for these facts, without another model call. */
async function stored(notice: Notice, facts: Fact[]) {
  const r = await nextStep(notice, facts, async () => {
    const sample = sampleFor(notice, facts)
    return (sample ? sample.decision : await storedDecision(notice.number, facts)) ?? { verdict: "unknown", passage: null, fact: null, veto: null }
  })
  return "verdict" in r ? r : null
}

createServer((req, res) => {
  const send = (status: number, value: unknown) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" })
    res.end(JSON.stringify(value))
  }
  route(req).then((v) => send(200, v), (e) => {
    if (e instanceof Bad) return send(e.status, { error: e.message })
    console.error(req.method, req.url?.split("?")[0], String(e))
    send(503, { error: "This part isn't answering right now." })
  })
}).listen(Number(process.env.PORT ?? 3001), process.env.HOST ?? "127.0.0.1")
