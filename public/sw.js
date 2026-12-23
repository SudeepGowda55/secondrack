// Opens the app with no signal. Answers from the server are never kept here: an old answer must not look new.
const KEEP = "secondrack-1"
self.addEventListener("install", (e) => { e.waitUntil(caches.open(KEEP).then((c) => c.addAll(["/", "/mockingbird.jpg"]))); self.skipWaiting() })
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()))
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return
  const page = e.request.mode === "navigate"
  // Pages: newest first, saved copy when offline. Built files have a hash in the name, so the saved one is right.
  const fresh = () => fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(KEEP).then((c) => c.put(page && url.pathname !== "/how" ? "/" : e.request, copy)) } return r })
  e.respondWith(page ? fresh().catch(() => caches.match(url.pathname === "/how" ? e.request : "/").then((r) => r ?? caches.match("/"))) : caches.match(e.request, { ignoreVary: true }).then((r) => r ?? fresh()))
})
