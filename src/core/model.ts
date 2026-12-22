import { BedrockRuntimeClient, ConverseCommand, type Message } from "@aws-sdk/client-bedrock-runtime"

export const MODEL = process.env.BEDROCK_MODEL_ID ?? "global.amazon.nova-2-lite-v1:0"
// Reads a notice again when the checks refuse the first card
export const READER = process.env.READER_MODEL_ID ?? "global.amazon.ergo-1.0"
const client = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION ?? "ap-southeast-2", maxAttempts: 5 })
export const usage: Record<string, { calls: number; input: number; output: number }> = {}

/** One capped call that must answer through a JSON schema. */
export async function ask<T>(system: string, messages: Message[], name: string, schema: object, maxTokens: number, model = MODEL): Promise<T> {
  const r = await client.send(
    new ConverseCommand({
      modelId: model,
      system: [{ text: system }],
      messages,
      inferenceConfig: { maxTokens, ...(model.includes("nova") && { temperature: 0 }) },
      toolConfig: {
        tools: [{ toolSpec: { name, inputSchema: { json: schema as never } } }],
        toolChoice: { tool: { name } },
      },
    }),
  )
  const u = (usage[model] ??= { calls: 0, input: 0, output: 0 })
  u.calls++
  u.input += (r.usage?.inputTokens ?? 0) + (r.usage?.cacheReadInputTokens ?? 0)
  u.output += r.usage?.outputTokens ?? 0
  const input = r.output?.message?.content?.find((c) => c.toolUse)?.toolUse?.input
  if (!input) throw new Error(`The model gave no ${name} answer (${r.stopReason})`)
  return input as T
}

export const user = (text: string): Message => ({ role: "user", content: [{ text }] })
