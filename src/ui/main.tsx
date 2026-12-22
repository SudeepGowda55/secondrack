import { render } from "preact"
import "@fontsource-variable/sofia-sans/wght.css"
import "@fontsource-variable/sofia-sans-extra-condensed/wght.css"
import "./style.css"
import { sendWaiting } from "./api.ts"
import { App } from "./app.tsx"

render(<App />, document.getElementById("app")!)
sendWaiting()
addEventListener("online", sendWaiting)
if (import.meta.env.PROD && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {})
