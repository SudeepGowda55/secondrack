import type { Fact, Verdict } from "./core/decide.ts"
import type { Question } from "./core/question.ts"

export type Card = { number: string; date: string; title: string; url: string; product: string; image: string | null; hazard: string; remedy: string }
export type Result = {
  verdict: Verdict; passage: string | null; fact: Fact | null; veto: string | null; limits: string | null
  from: "code" | "stored" | "model"
  /** Set when no model call was allowed: the notice's own words are shown to compare by eye */
  stopped: "life" | "day" | "person" | "down" | null
  /** Only on "outside": other notices on the volunteer's list that may cover the item, newest first */
  also: string[]
}
export type StepReply = { question: Question; from: string } | Result
export type ShelfItem = {
  id: number; item: string; number: string; verdict: "match" | "unknown" | "unchecked"; field: string | null; value: string | null; passage: string | null
  put_by: string | null; created_at: string; gone_at: string | null; gone_by: string | null; outcome: string | null; notice: Card | null
}
