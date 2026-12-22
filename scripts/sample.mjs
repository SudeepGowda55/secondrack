// Store the practice stroller's answers, taken from real checks on the deployed app.  node scripts/sample.mjs https://<app>
import { readFileSync, writeFileSync } from "node:fs"
const app = process.argv[2]
const { notice, says } = JSON.parse(readFileSync("data/samples.json"))
const post = async (facts) => (await fetch(`${app}/api/step`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ number: notice, says, facts }) })).json()
const card = (await (await fetch(`${app}/api/search?q=${encodeURIComponent(says)}`)).json()).cards.find((c) => c.number === notice)
const { question } = await post([])
const answers = []
let limits
for (const value of ["20115", "22300", "23174"]) {
  const facts = [{ field: question.field, value }]
  const r = await post(facts)
  if (r.stopped) throw new Error(`stopped: ${r.stopped}`)
  limits = r.limits
  answers.push({ facts, decision: { verdict: r.verdict, passage: r.passage, fact: r.fact, veto: r.veto } })
}
writeFileSync("data/samples.json", `${JSON.stringify({ at: new Date().toISOString().slice(0, 10), notice, says, card: { ...card, image: "/mockingbird.jpg" }, question, limits, answers }, null, 1)}\n`)
