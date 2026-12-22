import { useState } from "preact/hooks"
import { renderSVG } from "uqr"
import type { ShelfItem } from "../shared.ts"
import { cap, LABEL, time } from "./words.ts"
import type { Field } from "../core/question.ts"

export const shelfLink = (code: string) => `${location.origin}/shelf/${code}`
export const reason = (i: ShelfItem) =>
  i.verdict === "match" ? `${cap(LABEL[i.field as Field] ?? "label")} ${i.value} is in the recall.`
  : i.value ? `${cap(LABEL[i.field as Field])} ${i.value} doesn't settle it.` : "The label couldn't settle it."

export function Tag({ item, code }: { item: ShelfItem; code: string | null }) {
  return (
    <article class={`tag ${item.verdict}`} aria-label="Set aside tag">
      <p class="shout">Set aside</p>
      <p class="not">Do not sell</p>
      <p class="what">{item.item}</p>
      <p>{reason(item)}</p>
      {item.passage && <q>{item.passage}</q>}
      <div class="foot">
        <p><b>CPSC recall {item.number}</b><br />{time(item.created_at)}{item.put_by && <><br />Put aside by {item.put_by}</>}</p>
        {code && <span class="qr" role="img" aria-label="QR code for this shop's shelf" dangerouslySetInnerHTML={{ __html: renderSVG(shelfLink(code), { border: 0 }) }} />}
      </div>
    </article>
  )
}

export function ShareShelf({ code, here }: { code: string; here?: boolean }) {
  const [said, setSaid] = useState("")
  const share = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Set aside shelf", url: shelfLink(code) })
      else { await navigator.clipboard.writeText(shelfLink(code)); setSaid("Link copied") }
    } catch (e) { if ((e as Error).name !== "AbortError") setSaid("Copy it from the address bar on the shelf page") }
  }
  return <p class="share">{!here && <a class="open" href={`/shelf/${code}`}>Open the shelf</a>}<button class="plain" onClick={share}>Send the shelf link</button><span role="status">{said}</span></p>
}
