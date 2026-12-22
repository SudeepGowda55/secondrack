import type { ShelfItem } from "../shared.ts"
import { SAMPLE } from "./api.ts"

// Shown only on the example shelf, and labelled there as made up. The notices are real.
const row = (r: Partial<ShelfItem>): ShelfItem => ({
  id: 0, item: "", number: "", verdict: "match", field: null, value: null, passage: null, put_by: null, created_at: "", gone_at: null, gone_by: null, outcome: null, notice: null, ...r,
})
const url = (year: number, slug: string) => `https://www.cpsc.gov/Recalls/${year}/${slug}`
const card = (number: string, date: string, title: string, link: string) => ({ number, date, title, url: link, product: title, image: null, hazard: "", remedy: "" })

export const EXAMPLE_SHELF: ShelfItem[] = [
  row({ id: 4, item: "Mockingbird stroller, pale blue hood", number: "23161", field: "lot", value: "20115", passage: "with a lot number between 18322 and 22278", put_by: "Twisha", created_at: "2026-12-22T15:40:00+05:30", notice: SAMPLE.card }),
  row({ id: 3, item: "White cot with oak trim, label peeled off", number: "21706", verdict: "unknown", put_by: "Manvith", created_at: "2026-12-22T14:05:00+05:30", notice: card("21706", "2020-10-29", "Serena & Lily Recalls Nash Convertible Cribs Due to Injury Hazard (Recall Alert)", url(2021, "Serena-and-Lily-Recalls-Nash-Convertible-Cribs-Due-to-Injury-Hazard-Recall-Alert")) }),
  row({ id: 2, item: "Hug N' Tug monkey", number: "13079", field: "model", value: "80214", passage: "Sassy Hug N' Tug Monkey model #80214", put_by: "Oriel", created_at: "2026-12-21T11:20:00+05:30", gone_at: "2026-12-22T10:00:00+05:30", gone_by: "Sudeep", outcome: "binned", notice: card("13079", "2012-12-20", "Sassy and Carter's-branded Hug N’ Tug Baby Toys Recalled Due to Choking Hazard", url(2013, "Sassy-and-Carters-branded-Hug-N-Tug-Baby-Toys-Recalled-Due-to-Choking-Hazard")) }),
]
