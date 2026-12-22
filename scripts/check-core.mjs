// Self-check for the code that decides: formats, ranges, label matching
import assert from "node:assert"
import { inRange, nearMiss, readDate, settleFormat, textMatch } from "../src/core/compare.ts"
const range = (from, to, format, first = null) => ({ from, to, format, first })
assert.equal(inRange("0830", range("0725", "1014", "YYWW")), "pass")
assert.equal(inRange("1015", range("0725", "1014", "YYWW")), "fail")
assert.equal(inRange("15", range("0725", "1014", "YYWW")), "unreadable")
assert.equal(inRange("2019/05", range("May 2019", null, "date")), "pass")
assert.equal(inRange("04/2019", range("May 2019", null, "date")), "fail")
assert.equal(inRange("2019", range("May 2019", null, "date")), "unclear")
assert.equal(inRange("123", range("1000", "1999", "number")), "unreadable")
assert.equal(inRange("5420 99", range("5201", "5542", "number", 4)), "pass")
assert.deepEqual(readDate("01-Mar-21"), readDate("March 1, 2021"))
assert.deepEqual(readDate("13.02.2022"), readDate("Feb 13 2022"))
// 25019 = day 250 of 2019 = September 7, 2019. A plain-number reading would put it after 03320
assert.equal(settleFormat(range("25019", "03320", "number"), "25019 means September 7, 2019 and 03320 means February 2, 2020").format, "DDDYY")
assert(textMatch("OP301 I07", "OP301") > 0)
assert.equal(textMatch("HW162BP5", "HW162"), 0)
assert(nearMiss("BM-l0", "BM-10"))
console.log("core checks pass")
