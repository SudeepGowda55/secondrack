// Run a frozen set through the design the app ships, and hand the same model the whole label as the rival.
// node scripts/run.mjs data/cases-5.json docs/runs/run-5-unseen.json
import { readFileSync, writeFileSync } from "node:fs"
import { decide } from "../src/core/decide.ts"
import { MODEL } from "../src/core/model.ts"
import { getNotice, loadSnapshot, search } from "../src/core/notices.ts"
import { nextStep } from "../src/core/flow.ts"
loadSnapshot("data/recalls.json.gz")
const [file, out, only] = process.argv.slice(2)
const { cases } = JSON.parse(readFileSync(file))

const rows = []
for (const c of cases.filter((c) => !only || c.id === only)) {
  let cost = 0
  let calls = 0
  const row = { id: c.id, truth: c.truth, decider: c.decider }
  try {
    const listed = [c.says, `${c.says} ${c.label.brand ?? ""}`].map((q) => search(q, 8).some((n) => n.number === c.recall))
    row.listed = listed[0] ? "first words" : listed[1] ? "with the brand" : "no"
    if (row.listed === "no") row.verdict = "none"
    else {
      const facts = []
      const notice = getNotice(c.recall)
      for (;;) {
        const step = await nextStep(notice, facts, async (canAsk) => {
          const r = await decide(c.says, notice, facts, canAsk)
          cost += r.cost
          calls++
          return r.decision
        })
        if ("verdict" in step) { Object.assign(row, step); break }
        facts.push({ field: step.question.field, value: c.label[step.question.field] ?? null })
      }
      row.facts = facts
      row.firstDecides = c.decider.includes(facts[0].field)
    }
  } catch (e) { row.verdict = "error"; row.error = String(e); cost += e.cost ?? 0; calls++ }
  Object.assign(row, { calls, cost, ok: row.verdict === c.truth, harmful: (c.truth === "match" && ["outside", "none"].includes(row.verdict)) || (c.truth === "unknown" && ["outside", "none"].includes(row.verdict)) })
  rows.push(row)
  console.log(c.id.padEnd(26), `truth ${c.truth}`.padEnd(14), `said ${row.verdict}`.padEnd(13), row.ok ? "ok  " : "MISS", row.harmful ? "HARMFUL" : "", row.listed, (row.facts ?? []).map((f) => `${f.field}=${f.value}`).join(" | "), row.veto ?? "", row.error ?? "", `$${cost.toFixed(4)}`)
}
const n = (f) => rows.filter(f).length
const summary = { right: n((r) => r.ok), of: rows.length, harmful: n((r) => r.harmful), listed: n((r) => r.listed !== "no"), firstQuestionDecides: n((r) => r.firstDecides), calls: rows.reduce((a, r) => a + r.calls, 0), dollars: +rows.reduce((a, r) => a + r.cost, 0).toFixed(4) }
console.log(summary)
if (out && !only) writeFileSync(out, JSON.stringify({ cases: file, at: new Date().toISOString(), model: MODEL, summary, rows }, null, 1))
