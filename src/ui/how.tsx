import { useState } from "preact/hooks"
import { readPassage } from "../core/veto.ts"
import { SAMPLE } from "./api.ts"
import { Rail, Table } from "./app.tsx"

const [LOW, HIGH] = [17500, 23900]
const at = (n: number) => `${((n - LOW) / (HIGH - LOW)) * 100}%`

export function How() {
  const [lot, setLot] = useState(20115)
  const seen = readPassage("lot", String(lot), SAMPLE.limits)
  return (
    <>
      <Rail title="One number decides it" at="how" mood={seen === "in" ? "match" : "outside"} tall />
      <Table at="how">
        <section class="ruler">
          <p class="lead">Two strollers can look the same and only one is recalled. Slide the lot number and watch the notice's own range.</p>
          <div class="scale" aria-hidden="true">
            <i class="band" style={{ left: at(18322), right: `calc(100% - ${at(22278)})` }}><span>18322</span><span>22278</span></i>
            <i class="single" style={{ left: at(23174.5) }}><span>23174, 23175</span></i>
            <b style={{ left: at(lot) }}>{lot}</b>
          </div>
          <input type="range" min={LOW} max={HIGH} value={lot} aria-label="Lot number" aria-valuetext={`${lot}, ${seen === "in" ? "in the recall" : "outside this notice's range"}`} onInput={(e) => setLot(+e.currentTarget.value)} />
          <p class="read" aria-live="polite">{seen === "in" ? "In the recall." : "Outside this notice's range. Not a clearance."}</p>
          <blockquote>{SAMPLE.limits}</blockquote>
          <p class="source"><span>CPSC recall 23161. <a href={SAMPLE.card.url} target="_blank" rel="noreferrer">Read the notice</a></span></p>
        </section>

        <h2>Who does what</h2>
        <dl class="jobs">
          <div><dt>Code finds the notice</dt><dd>It searches all 10,144 notices CPSC has published, plus any new ones, and shows the pictures. You tap the one that looks like your item.</dd></div>
          <div><dt>Code picks the question</dt><dd>It reads the notice for the label fact that limits the recall, and shows the notice's own sentence about where that is printed.</dd></div>
          <div><dt>One model call gives the answer</dt><dd>Amazon Bedrock reads that one notice against your label. It must point at a passage and at the number you read.</dd></div>
          <div><dt>Code can only object</dt><dd>If the passage isn't in the notice word for word, or the numbers disagree with it, the answer becomes “can't tell, set it aside”.</dd></div>
        </dl>

        <h2>How well it does</h2>
        <p>Twelve recall notices that name a label fact, from a random draw, frozen with their answers before any model saw them. The items and labels were made up, and the test always tapped the right picture.</p>
        <dl class="numbers">
          <div><dt>11 of 12</dt><dd>answers right on the first and only run. The other one ran out of room and gave no answer, which the app shows as “can't tell”.</dd></div>
          <div><dt>0</dt><dd>recalled items called outside or not found.</dd></div>
          <div><dt>10 of 12</dt><dd>first questions asked for the fact that decides.</dd></div>
          <div><dt>0.3 cents</dt><dd>of model use per item, about.</dd></div>
        </dl>
        <p>Twelve is a small set, and no shop has used this yet. Since that run the model no longer sees your description, only the notice and the label, and has more room to finish. The twelve were not run again. An earlier design that turned notices into rules for code to apply did worse, so it was dropped.</p>

        <h2>What it won't do</h2>
        <ul class="plainlist">
          <li>It never says an item is safe. No notice found means only that.</li>
          <li>It covers US consumer product recalls. Not cars, food, medicine or car seats, which other agencies handle.</li>
          <li>It can't see the item. If the wrong picture is tapped, the answer is about the wrong notice.</li>
          <li>It stops calling the model when the day's allowance is spent, and shows you the notice's words to compare yourself.</li>
        </ul>
        <a class="go" href="/">Check an item</a>
      </Table>
    </>
  )
}
