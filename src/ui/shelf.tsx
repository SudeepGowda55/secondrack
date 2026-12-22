import { useEffect, useState } from "preact/hooks"
import type { ShelfItem } from "../shared.ts"
import { call, Failed, phone, sendWaiting } from "./api.ts"
import { Rail, Table } from "./app.tsx"
import { EXAMPLE_SHELF } from "./example.ts"
import { reason, ShareShelf, Tag } from "./tag.tsx"
import { time } from "./words.ts"

const DONE: Record<string, string> = { maker: "Dealt with through the maker", binned: "Thrown away", cleared: "Released after a second look" }

export function Shelf({ code: linked }: { code: string | null }) {
  const code = linked ?? phone.code
  const [items, setItems] = useState<ShelfItem[] | null>(null)
  const [note, setNote] = useState("")
  const [open, setOpen] = useState<number | null>(null)
  const waiting = phone.waiting.map((w) => w.tag)

  async function load() {
    await sendWaiting()
    const code = linked ?? phone.code
    if (!code) return
    try {
      const r = await call<{ items: ShelfItem[] }>(`shelf?code=${code}`)
      phone.keep(code, r.items)
      if (linked && !phone.code) phone.code = linked
      setItems(r.items)
      setNote("")
    } catch (e) {
      const copy = phone.copy(code)
      if (e instanceof Failed && e.status === 404) { setItems([]); return setNote("There's no shelf at this link. Check that the whole link was copied.") }
      setItems(copy?.items ?? [])
      setNote(copy ? `The shelf isn't answering. This is the copy this phone saved on ${time(copy.at)}.` : "The shelf isn't answering, and this phone has no saved copy. Try again in a minute.")
    }
  }
  useEffect(() => {
    load()
    const see = () => document.hidden || load()
    addEventListener("online", load)
    document.addEventListener("visibilitychange", see)
    return () => { removeEventListener("online", load); document.removeEventListener("visibilitychange", see) }
  }, [])

  async function done(i: ShelfItem, outcome: string) {
    try {
      await call("shelf/done", { code, id: i.id, outcome, by: phone.by })
      setOpen(null)
      await load()
    } catch (e) { setNote((e as Error).message) }
  }

  if (!code && waiting.length) return (
    <>
      <Rail title={`${waiting.length} set aside`} at="shelf" mood="unknown" />
      <Table at="shelf">
        <p class="lead">Held on this phone. It joins your shop's shelf by itself once the shelf answers.</p>
        <List items={waiting} />
        <a class="go" href="/">Check another item</a>
      </Table>
    </>
  )
  if (!code) return (
    <>
      <Rail title="Nothing set aside yet" at="shelf" />
      <Table at="shelf">
        <p class="lead">Your shop's shelf starts with the first item you set aside. Here is an example, made up to show how it looks. The recall notices in it are real.</p>
        <List items={EXAMPLE_SHELF} />
        <a class="go" href="/">Check an item</a>
      </Table>
    </>
  )
  const live = items?.filter((i) => !i.gone_at) ?? []
  const gone = items?.filter((i) => i.gone_at) ?? []
  return (
    <>
      <Rail title={items === null ? "Opening the shelf" : live.length ? `${live.length} set aside` : "Nothing set aside"} at="shelf" mood={live.length ? "match" : "plain"} />
      <Table at="shelf">
        <div role="status">{items === null && <p class="busy">Opening the shelf<i /><i /><i /></p>}{note && <p class="problem">{note}</p>}</div>
        {waiting.length > 0 && <><h2>Held on this phone until the shelf answers</h2><List items={waiting} /></>}
        {items !== null && !live.length && !note && <p class="lead">Everything here has been dealt with. New items land here the moment someone sets them aside.</p>}
        <List items={live} open={open} onOpen={(id) => setOpen(open === id ? null : id)} code={code} onDone={done} />
        {gone.length > 0 && <><h2>Dealt with</h2><List items={gone} /></>}
        <ShareShelf code={code} here />
        <p class="hint">Anyone with this link can see the shelf and add to it, so send it only to people who work the table.</p>
        <a class="plain" href="/">Check another item</a>
      </Table>
    </>
  )
}

function List({ items, open, onOpen, code, onDone }: { items: ShelfItem[]; open?: number | null; onOpen?: (id: number) => void; code?: string; onDone?: (i: ShelfItem, outcome: string) => void }) {
  return (
    <ul class="shelf">
      {items.map((i) => (
        <li key={i.id} class={`${i.verdict} ${i.gone_at ? "gone" : ""}`}>
          <div class="row">
            <div>
              <strong>{i.item}</strong>
              <p>{reason(i)} {i.notice && <a href={i.notice.url} target="_blank" rel="noreferrer">Recall {i.number}</a>}</p>
              <p class="who">{time(i.created_at)}{i.put_by && `, by ${i.put_by}`}{i.gone_at && `. ${DONE[i.outcome ?? ""]} ${time(i.gone_at)}${i.gone_by ? `, by ${i.gone_by}` : ""}`}</p>
            </div>
            {onOpen && <button class="plain" aria-expanded={open === i.id} onClick={() => onOpen(i.id)}>{open === i.id ? "Close" : "Tag and next step"}</button>}
          </div>
          {open === i.id && onDone && (
            <div class="two">
              <Tag item={i} code={code ?? null} />
              <div>
                <button class="go" onClick={() => print()}>Print the tag again</button>
                <h3>What happened to it?</h3>
                <div class="chips">{Object.entries(DONE).map(([k, name]) => <button key={k} onClick={() => onDone(i, k)}>{name}</button>)}</div>
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
