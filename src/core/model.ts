import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime"

export const MODEL = process.env.BEDROCK_MODEL_ID ?? "global.amazon.ergo-1.0"
const client = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION ?? "ap-southeast-2", maxAttempts: 2 })

// US dollars per token, Sydney, read 23 December 2026
const PRICE = { input: 1e-6, cacheWrite: 1.25e-6, output: 3e-6 }
// Ergo's reasoning counts here and its effort can't be lowered. Hard notices that finish have needed up to about 3,100.
// One that didn't finish at 4,000 didn't at 8,192 either, so more room only made the miss dearer.
export const MAX_TOKENS = 4000
/** The most one call can cost: prompt text is capped at 12,000 characters, about 4,000 tokens. */
export const WORST_CALL = 4000 * PRICE.cacheWrite + MAX_TOKENS * PRICE.output

/** One capped call that must answer through a JSON schema. */
export async function ask<T>(system: string, text: string, schema: object): Promise<{ answer: T; cost: number }> {
  const r = await client.send(
    new ConverseCommand({
      modelId: MODEL,
      system: [{ text: system }],
      messages: [{ role: "user", content: [{ text: text.slice(0, 12_000) }] }],
      inferenceConfig: { maxTokens: MAX_TOKENS },
      toolConfig: { tools: [{ toolSpec: { name: "answer", inputSchema: { json: schema as never } } }], toolChoice: { tool: { name: "answer" } } },
    }),
    { abortSignal: AbortSignal.timeout(45_000) },
  )
  const u = r.usage
  const cost = ((u?.inputTokens ?? 0) + (u?.cacheReadInputTokens ?? 0)) * PRICE.input + (u?.cacheWriteInputTokens ?? 0) * PRICE.cacheWrite + (u?.outputTokens ?? 0) * PRICE.output
  const answer = r.output?.message?.content?.find((c) => c.toolUse)?.toolUse?.input
  if (!answer) throw Object.assign(new Error(`The model gave no answer (${r.stopReason})`), { cost })
  return { answer: answer as T, cost }
}
