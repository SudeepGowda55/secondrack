// Self-check for the code that can overrule the model. No model calls.
import assert from "node:assert"
import { check } from "../src/core/decide.ts"
import { misread, readPassage } from "../src/core/veto.ts"
const lots = "with a lot number between 18322 and 22278, and lot numbers 23174 and 23175 only."
assert.equal(readPassage("lot", "20115", lots), "in")
assert.equal(readPassage("lot", "22300", lots), "out")
assert.equal(readPassage("lot", "23174", lots), "in")
assert.equal(readPassage("lot", "A2011", lots), null)
assert.equal(readPassage("date", "June 2009", "manufactured from July 2008 through May 2010"), "in")
assert.equal(readPassage("date", "2010-06", "manufactured from July 2008 through May 2010"), "out")
assert.equal(readPassage("date", "0716", "Affected units have a date code ending in 5 or 6."), null)
assert.equal(misread("P0100301", "Batch Number PO100301 printed"), "PO100301")
assert.equal(misread("PO100302", "Batch Number PO100301 printed"), null)
const notice = { description: `Strollers ${lots}` }
const facts = [{ field: "lot", value: "22300" }]
const say = (verdict, fact = "22300", passage = lots) => check({ verdict, fact, passage }, notice, facts, true)
assert.equal(say("outside").verdict, "outside")
assert.equal(say("match").verdict, "unknown", "the numbers disagree")
assert.equal(say("outside", "22300", "lot numbers between 1 and 2").verdict, "unknown", "invented passage")
assert.equal(say("outside", "99999").verdict, "unknown", "invented fact")
assert.deepEqual(check({ verdict: "ask", next: "date" }, notice, facts, true), { ask: "date" })
assert.equal(check({ verdict: "ask", next: "lot" }, notice, facts, true).verdict, "unknown", "never asks twice")
console.log("core checks pass")
