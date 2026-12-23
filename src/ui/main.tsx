import { render } from "preact"
import "@fontsource-variable/sofia-sans/wght.css"
import "@fontsource-variable/sofia-sans-extra-condensed/wght.css"
import "./style.css"
import { sendWaiting } from "./api.ts"
import { App } from "./app.tsx"

render(<App />, document.getElementById("app")!)
sendWaiting()
addEventListener("online", sendWaiting)
if (import.meta.env.PROD && "serviceWorker" in navigator) addEventListener("load", async () => {
  try {
    await navigator.serviceWorker.register("/sw.js")
    // This first visit's files loaded before the worker was in charge, so save them here or a reload with no signal is blank
    await document.fonts.ready
    const files = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.startsWith(`${location.origin}/assets/`))
    await (await caches.open("secondrack-1")).addAll(files)
  } catch (e) { console.warn("Offline copy not saved:", e) }
})
