import type { Notice } from "./notices.ts"

type Named = { Name?: string }
export type ApiRecall = {
  RecallNumber: string; RecallDate: string; Title: string; URL: string; Description: string
  Products?: Named[]; Manufacturers?: Named[]; Importers?: Named[]; Distributors?: Named[]; Hazards?: Named[]; Remedies?: Named[]; Retailers?: Named[]
  Images?: { URL: string }[]
}
const text = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim()
const names = (a?: Named[]) => (a ?? []).map((x) => text(x.Name)).filter(Boolean)

/** Keep only the fields the app uses from CPSC's recall API. */
export const slim = (r: ApiRecall): Notice => ({
  number: r.RecallNumber,
  date: r.RecallDate.slice(0, 10),
  title: text(r.Title),
  url: r.URL,
  description: text(r.Description),
  products: names(r.Products),
  firms: names([...(r.Manufacturers ?? []), ...(r.Importers ?? []), ...(r.Distributors ?? [])]),
  hazard: names(r.Hazards).join(" "),
  remedy: names(r.Remedies).join(" "),
  sold: names(r.Retailers).join(" "),
  image: r.Images?.[0]?.URL ?? null,
})
