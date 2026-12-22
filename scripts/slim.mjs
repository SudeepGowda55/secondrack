// Keep only the fields the app uses, from .cache/recalls.json into data/recalls.json.gz
import { readFileSync, writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { slim } from "../src/core/slim.ts"
const all = JSON.parse(readFileSync(".cache/recalls.json", "utf8")).map(slim)
all.sort((a, b) => b.date.localeCompare(a.date))
const out = gzipSync(JSON.stringify(all), { level: 9 })
writeFileSync("data/recalls.json.gz", out)
console.log(all.length, "recalls", (out.length / 1e6).toFixed(2), "MB")
