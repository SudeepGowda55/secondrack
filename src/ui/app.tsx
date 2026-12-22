import type { ComponentChildren } from "preact"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { sendWaiting } from "./api.ts"
import { Check } from "./check.tsx"
import { How } from "./how.tsx"
import { hangRack, type Mood } from "./rack.ts"
import { Shelf } from "./shelf.tsx"

const path = () => location.pathname.replace(/\/$/, "") || "/"
let rack: ReturnType<typeof hangRack> = null

/** The rail with the headline printed across the cloth. `at` changes when the screen does, which slides the rail along. */
export function Rail({ title, at, mood = "plain", tall }: { title: string; at: string; mood?: Mood; tall?: boolean }) {
  const h1 = useRef<HTMLHeadingElement>(null)
  const seen = useRef("")
  useEffect(() => {
    if (seen.current && seen.current !== at) {
      rack?.along(Math.min(900, innerWidth * 0.8))
      h1.current?.focus({ preventScroll: true })
      scrollTo({ top: 0 })
    }
    seen.current = at
  }, [at])
  useEffect(() => rack?.dye(mood), [mood, at])
  return (
    <header class={`rail ${tall ? "tall" : ""}`} data-mood={mood}>
      <h1 ref={h1} tabIndex={-1} key={title}>
        {title.split(" ").map((w, i) => <><span class="hung" style={{ "--i": i }}>{w}</span>{" "}</>)}
      </h1>
    </header>
  )
}

export function Table({ children, at }: { children: ComponentChildren; at: string }) {
  return <main class="table" key={at}>{children}</main>
}

const GitHub = () => (
  <a class="round" href={__REPO__} target="_blank" rel="noreferrer" aria-label="GitHub repository">
    <svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.49c-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z" /></svg>
  </a>
)

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [online, setOnline] = useState(navigator.onLine)
  useLayoutEffect(() => {
    try { rack = hangRack(canvas.current!) } catch (e) { console.warn("The rail needs WebGL2:", e) }
    if (!rack) document.documentElement.classList.add("no-rack")
    const set = () => { setOnline(navigator.onLine); sendWaiting() }
    sendWaiting()
    addEventListener("online", set)
    addEventListener("offline", set)
  }, [])
  const here = path()
  const link = (to: string, name: string) => <a href={to} aria-current={here === to || (to === "/shelf" && here.startsWith("/shelf/")) ? "page" : undefined}>{name}</a>
  return (
    <>
      <nav aria-label="Main">
        <a class="logo" href="/">Secondrack</a>
        <span class="links">{link("/shelf", "Shelf")}{link("/how", "How it decides")}{__REPO__ && <GitHub />}</span>
      </nav>
      {!online && <p class="offline" role="status">No signal. The practice item and your saved shelf still work. Anything you set aside waits on this phone.</p>}
      <canvas ref={canvas} class="cloth" aria-hidden="true" />
      {here === "/how" ? <How /> : here.startsWith("/shelf") ? <Shelf code={here.split("/")[2] ?? null} /> : <Check />}
    </>
  )
}
