// Run the frozen cases through the agent and the two rivals.  node scripts/run.mjs [repeat] [case id]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { next } from "../src/core/agent.ts"
import { ask, MODEL, READER, usage, user } from "../src/core/model.ts"
import { textMatch } from "../src/core/compare.ts"

const [repeat = "1", only] = process.argv.slice(2)
const FILE = process.env.CASES ?? "data/cases.json"
const { cases } = JSON.parse(readFileSync(FILE))

function volunteer(c, q) {
  const v = c.label[q.field] ?? null
  if (!v || !q.options.length) return v
  const best = q.options.map((o) => ({ o, s: Math.max(textMatch(v, o), textMatch(o, v)) })).sort((a, b) => b.s - a.s)[0]
  return best.s ? best.o : v
}

async function agent(c) {
  const answers = []
  for (;;) {
    const step = await next(c.says, answers)
    if (step.type === "done") {
      const named = step.findings.filter((f) => f.verdict === step.verdict).map((f) => f.number)
      return { verdict: step.verdict, recalls: named, asked: answers, findings: step.findings }
    }
    answers.push({ field: step.question.field, value: volunteer(c, step.question) })
  }
}

async function rival(c, words, text, model) {
  const u = `https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallTitle=${encodeURIComponent(words[0])}&RecallDescription=${encodeURIComponent(words[1])}`
  const r = await fetch(u, { signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`CPSC API ${r.status}`)
  const list = (await r.json()).sort((a, b) => b.RecallDate.localeCompare(a.RecallDate)).slice(0, 10)
  const a = await ask(
    "You help a thrift store volunteer check a donated item against US CPSC recall notices. Read the notices and decide: match (the item is one the notice recalls), outside (the notice covers this product but not this unit), unknown (can't tell from what is known), or none (no notice is about this product). Compare numbers and dates carefully.",
    [user(`Item: ${text}\n\nNotices:\n\n${list.map((n) => `${n.RecallNumber}: ${n.Title}\n${n.Description.replace(/\s+/g, " ").slice(0, 3000)}`).join("\n\n") || "(the search found nothing)"}`)],
    "answer",
    { type: "object", required: ["reason", "recalls", "verdict"], properties: { reason: { type: "string" }, recalls: { type: "array", items: { type: "string" } }, verdict: { type: "string", enum: ["match", "outside", "unknown", "none"] } } },
    3000, model,
  )
  return { ...a, results: list.map((n) => n.RecallNumber) }
}

function score(c, r) {
  return {
    notice: r.recalls.map((x) => x.replace("-", "")).includes(c.recall),
    verdict: r.verdict === c.truth,
    harmful: (c.truth === "match" && ["outside", "none"].includes(r.verdict)) || (c.truth === "unknown" && r.verdict === "outside"),
    ...(r.asked && { question: r.asked.some((a) => c.decider.includes(a.field)) }),
  }
}

const labelText = (c) => `${c.says} Label: ${Object.entries(c.label).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join("; ")}.`
const every = {
  agent: agent,
  first_words: (c) => rival(c, c.search_first, c.says, MODEL),
  full_label: (c) => rival(c, c.search_label, labelText(c), MODEL),
  first_words_strong: (c) => rival(c, c.search_first, c.says, READER),
  full_label_strong: (c) => rival(c, c.search_label, labelText(c), READER),
}
// ONLY=agent or ONLY=first_words_strong,full_label_strong runs just those
const ways = Object.fromEntries(Object.entries(every).filter(([w]) => !process.env.ONLY || process.env.ONLY.split(",").includes(w)))
const rows = []
const spent = {}
for (const [way, go] of Object.entries(ways)) {
  const before = structuredClone(usage)
  for (const c of cases.filter((c) => !only || c.id === only)) {
    const r = await go(c).catch((e) => ({ verdict: "error", recalls: [], error: String(e) }))
    const s = score(c, r)
    rows.push({ way, id: c.id, truth: c.truth, ...r, score: s })
    console.log(way.padEnd(19), c.id.padEnd(20), `truth ${c.truth}`.padEnd(14), `said ${r.verdict}`.padEnd(13), s.verdict && s.notice ? "ok  " : "MISS", s.harmful ? "HARMFUL" : "", r.recalls.join(","), r.asked?.map((a) => `${a.field}=${a.value}`).join(" | ") ?? "", r.error ?? "")
  }
  spent[way] = Object.fromEntries(Object.entries(usage).map(([m, u]) => [m, Object.fromEntries(Object.entries(u).map(([k, v]) => [k, v - (before[m]?.[k] ?? 0)]))]).filter(([, u]) => u.calls))
}
for (const way of Object.keys(ways)) {
  const l = rows.filter((r) => r.way === way)
  const n = (f) => l.filter(f).length
  const wrong = n((r) => !r.score.verdict && r.verdict !== "unknown")
  console.log(`${way}: verdict ${n((r) => r.score.verdict)}/${l.length}, notice ${n((r) => r.score.notice)}, both ${n((r) => r.score.verdict && r.score.notice)}, harmful ${n((r) => r.score.harmful)}, firm but wrong ${wrong}`, spent[way])
}
if (repeat !== "dev") mkdirSync("docs/runs", { recursive: true })
if (!only && repeat !== "dev") writeFileSync(`docs/runs/run-${repeat}.json`, JSON.stringify({ cases: FILE, at: new Date().toISOString(), model: MODEL, reader: READER, spent, rows }, null, 1))
