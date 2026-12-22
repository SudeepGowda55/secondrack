import type { Decision, Fact, Verdict } from "./decide.ts"
import type { Notice } from "./notices.ts"
import { pickQuestion, type Question } from "./question.ts"

export const MAX_QUESTIONS = 3
export type Step = { question: Question } | { verdict: Verdict; passage: string | null; fact: Fact | null; veto: string | null }

/** Ask for one label fact, then judge. The judge is passed in, so caps and stored answers live outside. */
export async function nextStep(notice: Notice, facts: Fact[], judge: (canAsk: boolean) => Promise<Decision>): Promise<Step> {
  const asked = facts.map((f) => f.field)
  const next = pickQuestion(notice, asked)
  if (!facts.length) return { question: next! }
  // Nothing read off the label: try one more place, then stop. That needs no model.
  if (!facts.some((f) => f.value)) return facts.length < 2 && next ? { question: next } : { verdict: "unknown", passage: null, fact: null, veto: null }
  const decision = await judge(facts.length < MAX_QUESTIONS)
  if ("ask" in decision) return { question: pickQuestion(notice, asked, decision.ask) ?? { field: decision.ask, where: null, limits: null } }
  return decision
}
