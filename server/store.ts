import { createHash, createHmac, randomBytes } from "node:crypto"
import { createClient } from "@aws-amplifygen3/backend-client-js"
import { fromNodeProviderChain } from "@aws-sdk/credential-providers"
import type { Decision, Fact } from "../src/core/decide.ts"
import { WORST_CALL } from "../src/core/model.ts"

const micros = (dollars: number) => Math.ceil(dollars * 1e6)
export const CAPS = {
  day: Number(process.env.CALLS_PER_DAY ?? 25),
  person: Number(process.env.CALLS_PER_PERSON ?? 8),
  dollars: Number(process.env.MODEL_BUDGET_DOLLARS ?? 0.3),
}

let client: ReturnType<typeof createClient> | null = null
function db() {
  if (!process.env.AMPLIFY_BACKEND_URL) throw new Error("no backend URL")
  // The app's own IAM role signs each request. There is no database key to leak.
  return (client ??= createClient(process.env.AMPLIFY_BACKEND_URL, { awsCredentialsProvider: fromNodeProviderChain() }))
}
type Reply<T> = { data: T | null; error: { message: string; code?: string } | null }
async function must<T>(q: PromiseLike<unknown>): Promise<T> {
  const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("the database took too long")), 8000).unref())
  const { data, error } = (await Promise.race([q, late])) as Reply<T>
  if (error) throw new Error(`${error.code ?? ""} ${error.message}`)
  return data as T
}

/** Kept as a keyed hash, never as an address. An IPv6 phone changes the end of its address, so only its network counts. */
export const visitorOf = (ip: string) => createHmac("sha256", process.env.VISITOR_SALT ?? "local").update(ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip).digest("hex").slice(0, 24)

const keyOf = (number: string, facts: Fact[]) =>
  createHash("sha256").update(JSON.stringify([number, facts.map((f) => [f.field, f.value?.toUpperCase().replace(/\s+/g, " ").trim() ?? null])])).digest("hex")

export const UNFINISHED = "The check did not finish."
/** A check that ran out of room is kept for a day, so trying again at once costs nothing. */
export async function storedDecision(number: string, facts: Fact[]): Promise<Decision | null> {
  const row = await must<{ decision: Decision; created_at: string } | null>(db().from("checks").select("decision,created_at").eq("key", keyOf(number, facts)).maybeSingle())
  if (!row || ("veto" in row.decision && row.decision.veto === UNFINISHED && Date.now() - Date.parse(row.created_at) > 86_400_000)) return null
  return row.decision
}
export const storeDecision = (number: string, facts: Fact[], decision: Decision) =>
  must(db().from("checks").upsert({ key: keyOf(number, facts), number, decision, created_at: new Date().toISOString() }, { onConflict: "key" }))

export type Refusal = "life" | "day" | "person"
export const reserve = (visitor: string) =>
  must<{ id?: number; refused?: Refusal }>(db().rpc("reserve_check", { p_visitor: visitor, p_worst: micros(WORST_CALL), p_day: CAPS.day, p_person: CAPS.person, p_life: micros(CAPS.dollars) }))
export const settle = (id: number, dollars: number) => must(db().from("model_calls").update({ micros: micros(dollars), settled: true }).eq("id", id))
export async function spent() {
  const rows = await must<{ micros: number }[]>(db().from("model_calls").select("micros").limit(1000))
  return { calls: rows.length, dollars: rows.reduce((a, r) => a + r.micros, 0) / 1e6 }
}

export type ShelfItem = {
  id: number; item: string; number: string; verdict: "match" | "unknown" | "unchecked"; field: string | null; value: string | null
  passage: string | null; put_by: string | null; created_at: string; gone_at: string | null; gone_by: string | null; outcome: string | null
}
const SHOWN = "id,item,number,verdict,field,value,passage,put_by,created_at,gone_at,gone_by,outcome"
// 16 characters from 32: nobody finds a shop's shelf by guessing
export const isCode = (s: unknown): s is string => typeof s === "string" && /^[a-hj-km-np-z2-9]{16}$/.test(s)
const newCode = () => [...randomBytes(16)].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("")

export const getShelf = async (code: string) => {
  const shelf = await must<{ code: string } | null>(db().from("shelves").select("code").eq("code", code).maybeSingle())
  return shelf && must<ShelfItem[]>(db().from("shelf_items").select(SHOWN).eq("shelf", code).order("created_at", { ascending: false }).limit(200))
}

export async function putOnShelf(code: string | null, visitor: string, row: Omit<ShelfItem, "id" | "created_at" | "gone_at" | "gone_by" | "outcome">) {
  const since = new Date(Date.now() - 86_400_000).toISOString()
  // shortcut: the count and the insert are two steps, so a burst can pass the limit by a few rows. Move into SQL if that ever matters.
  const mine = (await must<{ id: number }[]>(db().from("shelf_items").select("id").eq("visitor", visitor).gte("created_at", since).limit(60))).length
  if (mine >= 60) return null
  if (code && !(await must(db().from("shelves").select("code").eq("code", code).maybeSingle()))) return null
  if (!code) await must(db().from("shelves").insert({ code: (code = newCode()) }))
  const item = await must<ShelfItem>(db().from("shelf_items").insert({ ...row, shelf: code, visitor }).select(SHOWN).single())
  return { code, item }
}
export const takeOff = (code: string, id: number, outcome: string, gone_by: string | null) =>
  must<ShelfItem[]>(db().from("shelf_items").update({ outcome, gone_by, gone_at: new Date().toISOString() }).eq("shelf", code).eq("id", id).select(SHOWN))
