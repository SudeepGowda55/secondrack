import { useEffect, useRef, useState } from "preact/hooks"
import type { Fact } from "../core/decide.ts"
import type { Question } from "../core/question.ts"
import type { Card, Result, ShelfItem, StepReply } from "../shared.ts"
import { call, Failed, isSample, phone, SAMPLE, setAside, step } from "./api.ts"
import { Rail, Table } from "./app.tsx"
import { ShareShelf, Tag } from "./tag.tsx"
import { ALSO, ASK, cap, day, ELSEWHERE, EXAMPLE, HOW, LABEL, STOPPED, VERDICT } from "./words.ts"

type Item = { card: Card; says: string; cards: Card[] }
type View =
  | { at: "start" }
  | { at: "brand"; kind: string; name: string }
  | { at: "pick"; says: string; cards: Card[] }
  | ({ at: "look"; facts: Fact[]; question: Question } & Item)
  | ({ at: "answer"; facts: Fact[]; result: Result } & Item)
  | { at: "none"; says: string }
  | ({ at: "tag"; item: ShelfItem; code: string | null; facts: Fact[]; result: Result } & Item)

type Status = { notices: number; snapshot: string; up: boolean | null; added: number }
const KINDS = [["stroller", "Stroller"], ["cot", "Cot or crib"], ["heater", "Heater"], ["toy", "Toy"], ["kitchen", "Kitchen"], ["lamp", "Lamp"]]

export function Check() {
  const [view, setView] = useState<View>(() => (history.state?.at ? history.state : { at: "start" }))
  const [turn, setTurn] = useState(0)
  const [busy, setBusy] = useState("")
  const [problem, setProblem] = useState("")
  const [status, setStatus] = useState<Status | null>(null)

  // Each screen is a history entry, so the phone's own back button works
  const go = (v: View) => { history.pushState(v, ""); setView(v); setTurn((t) => t + 1); setProblem("") }
  useEffect(() => {
    const back = (e: PopStateEvent) => { setView(e.state?.at ? e.state : { at: "start" }); setTurn((t) => t + 1); setProblem(""); setBusy("") }
    addEventListener("popstate", back)
    call<Status>("status").then(setStatus, () => {})
    return () => removeEventListener("popstate", back)
  }, [])

  async function work(what: string, run: () => Promise<void>) {
    if (busy) return
    setBusy(what)
    setProblem("")
    try { await run() } catch (e) { setProblem(e instanceof Failed ? e.message : "Something went wrong. Try again."); console.error(e) }
    setBusy("")
  }
  const find = (says: string) => work("Looking through the notices", async () => {
    const { cards } = await call<{ cards: Card[] }>(`search?q=${encodeURIComponent(says)}`)
    go(cards.length ? { at: "pick", says, cards } : { at: "none", says })
  })
  const move = ({ card, says, cards }: Item, facts: Fact[]) => work(facts.length ? "Reading the notice against your label" : "Opening the notice", async () => {
    const reply: StepReply = await step(card.number, says, facts)
    const item = { card, says, cards, facts }
    go("question" in reply ? { at: "look", ...item, question: reply.question } : { at: "answer", ...item, result: reply })
  })
  const practise = () => move({ card: SAMPLE.card, says: SAMPLE.says, cards: [] }, [])

  const at = `${view.at}${turn}`
  const talk = <div class="talk" role="status">{busy && <p class="busy">{busy}<i /><i /><i /></p>}{problem && <p class="problem">{problem}</p>}</div>

  if (view.at === "start") return (
    <>
      <Rail title="Check it before it goes on the rack" at={at} tall />
      <Table at={at}>
        <div class="two start">
          <section class="practice">
            <img src="/mockingbird.jpg" width="508" height="720" alt="A single stroller with a pale blue hood, black seat and silver frame" />
            <div>
              <h2>Someone just left this stroller</h2>
              <p>It's a real recall. See what to look for, read one number, get an answer.</p>
              <button class="go" onClick={practise}>Check this stroller</button>
            </div>
          </section>
          <section>
            <h2>Or check what's in your hands</h2>
            <Search onSay={find} busy={!!busy} />
            <p class="hint">No brand on it? Start with what it is.</p>
            <div class="chips">{KINDS.map(([kind, name]) => <button key={kind} onClick={() => go({ at: "brand", kind, name })}>{name}</button>)}</div>
            {talk}
          </section>
        </div>
        <p class="footnote">{status ? <Fresh status={status} /> : "US product recalls from the Consumer Product Safety Commission."} Secondrack never says an item is safe.</p>
      </Table>
    </>
  )
  if (view.at === "brand") return (
    <>
      <Rail title="Whose name is on it?" at={at} />
      <Table at={at}><Brand kind={view.kind} name={view.name} onSay={find} busy={!!busy} />{talk}</Table>
    </>
  )
  if (view.at === "pick") return (
    <>
      <Rail title="Does one of these look like it?" at={at} />
      <Table at={at}>
        <p class="lead">Tap the closest. For “{view.says}”.</p>
        <ul class="cards">
          {view.cards.map((c) => (
            <li key={c.number}>
              <button onClick={() => move({ card: c, says: view.says, cards: view.cards }, [])} disabled={!!busy}>
                <Photo card={c} />
                <strong>{c.product}</strong>
                <span>Recalled {day(c.date)}</span>
              </button>
            </li>
          ))}
        </ul>
        {talk}
        <button class="plain" onClick={() => go({ at: "none", says: view.says })}>None of these</button>
      </Table>
    </>
  )
  if (view.at === "look") {
    const sample = isSample(view.card.number, view.says)
    const answer = (value: string | null) => move(view, [...view.facts, { field: view.question.field, value }])
    return (
      <>
        <Rail title={view.facts.length ? "One more place to look" : "Turn it over and look here"} at={at} />
        <Table at={at}>
          <div class="two">
            <section>
              <h2 class="small">{view.question.where ? "The notice says" : "Where to look"}</h2>
              {view.question.where ? <blockquote class="where">{view.question.where}</blockquote> : <p class="where">{ELSEWHERE}</p>}
              <p class="source"><Photo card={view.card} /><span>{view.card.title}. <a href={view.card.url} target="_blank" rel="noreferrer">Read the notice</a></span></p>
            </section>
            <section>
              <Ask key={at} question={view.question} onAnswer={answer} busy={!!busy} sample={sample} />
              {talk}
            </section>
          </div>
        </Table>
      </>
    )
  }
  if (view.at === "answer") {
    const { result, card } = view
    const v = VERDICT[result.verdict]
    const rest = view.cards.filter((c) => c.number !== card.number)
    const also = (result.also ?? []).map((n) => rest.find((c) => c.number === n)).find(Boolean)
    return (
      <>
        <Rail title={result.stopped ? "Compare it by eye" : v.title} at={at} mood={result.verdict} />
        <Table at={at}>
          <p class="lead">{result.stopped ? `${STOPPED[result.stopped]} ${result.limits ? "Compare the label with the notice's own words:" : "We couldn't pick out the affected numbers in this notice. Open it, compare the label with it, and keep the item back until you have."}` : v.line}</p>
          {also && (
            <section class="also">
              <Photo card={also} />
              <div>
                <h2>{ALSO(also.date > card.date)}</h2>
                <p>{also.title}, {day(also.date)}.</p>
                <button class="go" disabled={!!busy} onClick={() => move({ card: also, says: view.says, cards: rest }, [])}>Check that notice</button>
              </div>
            </section>
          )}
          <div class="two">
            <section class="proof">
              {view.facts.map((f) => <p key={f.field}><span>On the item</span><b>{cap(LABEL[f.field])} {f.value ?? "not found"}</b></p>)}
              {(result.stopped ? result.limits : result.passage ?? result.limits) && <p><span>In the notice</span><q>{result.stopped ? result.limits : result.passage ?? result.limits}</q></p>}
              {result.veto && <p><span>Why not surer</span>{result.veto}</p>}
              <p class="source"><Photo card={card} /><span>CPSC recall {card.number}, {day(card.date)}. {card.title}. <a href={card.url} target="_blank" rel="noreferrer">Read the notice</a></span></p>
            </section>
            <section>
              {result.verdict === "outside"
                ? <>
                    {rest.length > 0 && <button class={also ? "plain" : "go"} onClick={() => go({ at: "pick", says: view.says, cards: rest })}>Look at the other notices</button>}
                    <button class={rest.length ? "plain" : "go"} onClick={() => go({ at: "start" })}>Check another item</button>
                    {isSample(card.number, view.says) && <button class="plain" onClick={practise}>Try another label</button>}
                  </>
                : <PutAside sample={isSample(card.number, view.says)} busy={!!busy} onPut={(item, by) => work("Writing the tag", async () => {
                    const tag: ShelfItem = {
                      id: Date.now(), item, number: card.number, verdict: result.verdict === "match" ? "match" : "unknown", field: result.fact?.field ?? null, value: result.fact?.value ?? null,
                      passage: result.passage, put_by: by || null, created_at: new Date().toISOString(), gone_at: null, gone_by: null, outcome: null, notice: card,
                    }
                    const saved = await setAside({ number: card.number, says: view.says, facts: view.facts, item, by }, tag)
                    go({ ...view, at: "tag", item: saved?.item ?? tag, code: saved?.code ?? null })
                  })} name={isSample(card.number, view.says) ? "Mockingbird stroller, pale blue hood" : view.says} />}
              {talk}
              {result.verdict === "match" && card.remedy && <details><summary>What the notice tells owners to do</summary><p>{card.remedy}</p></details>}
              {HOW(result) && <p class="how">{HOW(result)}</p>}
            </section>
          </div>
        </Table>
      </>
    )
  }
  if (view.at === "none") return (
    <>
      <Rail title={VERDICT.none.title} at={at} mood="outside" />
      <Table at={at}>
        <p class="lead">{VERDICT.none.line}</p>
        <p>For “{view.says}”, {status ? <>looking through <Fresh status={status} /></> : "in the notices we hold."} Many recalls never reach this list, and one may come later.</p>
        <h2>Try different words</h2>
        <Search onSay={find} busy={!!busy} value={view.says} />
        {talk}
      </Table>
    </>
  )
  return (
    <>
      <Rail title="Tag it and put it aside" at={at} mood={view.result.verdict} />
      <Table at={at}>
        <div class="two">
          <Tag item={view.item} code={view.code} />
          <section>
            {view.code
              ? <><h2>The next shift can see it</h2><p>It's on this shop's shelf, with the reason. Send the link to anyone who covers the table.</p><ShareShelf code={view.code} /></>
              : <><h2>Held on this phone</h2><p>The shelf isn't answering, so this waits here and joins the shelf by itself when it is back. The tag is good now.</p></>}
            <button class="go" onClick={() => print()}>Print the tag</button>
            <p class="hint">No printer? Copy the recall number onto a sticky note.</p>
            <button class="plain" onClick={() => go({ at: "start" })}>Check another item</button>
          </section>
        </div>
      </Table>
    </>
  )
}

function Fresh({ status }: { status: Status }) {
  return status.up === false
    ? <>{status.notices.toLocaleString("en")} US recall notices, saved on {day(status.snapshot)}. CPSC isn't answering just now, so anything newer is missing.</>
    : <>{status.notices.toLocaleString("en")} US recall notices, checked with CPSC for new ones today.</>
}

function Photo({ card }: { card: Card }) {
  const [broken, setBroken] = useState(!card.image)
  return broken ? <span class="photo none" aria-hidden="true">No photo</span> : <img class="photo" src={card.image!} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setBroken(true)} />
}

function Search({ onSay, busy, value = "" }: { onSay: (s: string) => void; busy: boolean; value?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <form onSubmit={(e) => { e.preventDefault(); const v = input.current!.value.trim(); v.length > 1 ? onSay(v) : input.current!.focus() }}>
      <label for="says">What is it, and what does it say on it?</label>
      <div class="field"><input ref={input} id="says" type="search" defaultValue={value} maxLength={200} autoComplete="off" placeholder="Air fryer, Secura" /><button disabled={busy}>Find it</button></div>
    </form>
  )
}

function Brand({ kind, name, onSay, busy }: { kind: string; name: string; onSay: (s: string) => void; busy: boolean }) {
  const [brands, setBrands] = useState<string[] | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const say = (brand: string) => onSay(`${name} ${brand}`)
  useEffect(() => { call<{ brands: string[] }>(`brands?kind=${kind}`).then((r) => setBrands(r.brands), () => setBrands([])) }, [kind])
  return (
    <>
      <p class="lead">Look on the front, then on any label underneath or inside.</p>
      <div class="chips big">{brands === null ? <p class="busy">Finding the names we see most<i /><i /><i /></p> : brands.map((b) => <button key={b} disabled={busy} onClick={() => say(b)}>{b}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); const v = input.current!.value.trim(); v ? say(v) : input.current!.focus() }}>
        <label for="brand">Another name</label>
        <div class="field"><input ref={input} id="brand" maxLength={60} autoComplete="off" /><button disabled={busy}>Find it</button></div>
      </form>
      <button class="plain" disabled={busy} onClick={() => onSay(name)}>There's no name on it</button>
    </>
  )
}

function Ask({ question, onAnswer, busy, sample }: { question: Question; onAnswer: (v: string | null) => void; busy: boolean; sample: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      {sample && (
        <div class="labels">
          <p>Tap the label you found on the stroller:</p>
          {["20115", "22300"].map((lot) => <button key={lot} class="label" disabled={busy} onClick={() => onAnswer(lot)}><small>Mockingbird</small>Lot No. <b>{lot}</b></button>)}
          <p class="hint">These two labels are made up for practice. The notice is real.</p>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); const v = input.current!.value.trim(); v ? onAnswer(v) : input.current!.focus() }}>
        <label for="value">{sample ? "Or type a lot number yourself" : ASK[question.field]}</label>
        <div class="field"><input ref={input} id="value" maxLength={60} autoComplete="off" autoCapitalize="characters" spellcheck={false} placeholder={`Like ${EXAMPLE[question.field]}`} /><button disabled={busy}>Check</button></div>
      </form>
      <button class="plain" disabled={busy} onClick={() => onAnswer(null)}>It's worn off or missing</button>
    </>
  )
}

function PutAside({ onPut, busy, name, sample }: { onPut: (item: string, by: string) => void; busy: boolean; name: string; sample: boolean }) {
  const item = useRef<HTMLInputElement>(null)
  const by = useRef<HTMLInputElement>(null)
  return (
    <form class="aside" onSubmit={(e) => { e.preventDefault(); phone.by = by.current!.value.trim(); onPut(item.current!.value.trim() || name, phone.by) }}>
      <button class="go" disabled={busy}>Set it aside and make a tag</button>
      {sample && <p class="hint">Practice is fine: it goes on your own shelf, not a real shop's.</p>}
      <div class="pair">
        <span><label for="item">Item, as the tag will say it</label><input ref={item} id="item" defaultValue={name.slice(0, 120)} maxLength={120} /></span>
        <span><label for="by">Your first name (optional)</label><input ref={by} id="by" defaultValue={phone.by} maxLength={40} autoComplete="given-name" /></span>
      </div>
    </form>
  )
}
