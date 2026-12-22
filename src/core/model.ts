import { BedrockRuntimeClient, ConverseCommand, type Message } from "@aws-sdk/client-bedrock-runtime"

export const MODEL = process.env.BEDROCK_MODEL_ID ?? "global.amazon.nova-2-lite-v1:0"
const client = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION ?? "ap-southeast-2" })
export const usage = { calls: 0, input: 0, output: 0 }

/** One capped call that must answer through a JSON schema. */
export async function ask<T>(system: string, messages: Message[], name: string, schema: object, maxTokens: number): Promise<T> {
  const r = await client.send(
    new ConverseCommand({
      modelId: MODEL,
      system: [{ text: system }],
      messages,
      inferenceConfig: { maxTokens, temperature: 0 },
      toolConfig: {
        tools: [{ toolSpec: { name, inputSchema: { json: schema as never } } }],
        toolChoice: { tool: { name } },
      },
    }),
  )
  usage.calls++
  usage.input += r.usage?.inputTokens ?? 0
  usage.output += r.usage?.outputTokens ?? 0
  const input = r.output?.message?.content?.find((c) => c.toolUse)?.toolUse?.input
  if (!input) throw new Error(`The model gave no ${name} answer (${r.stopReason})`)
  return input as T
}

export const user = (text: string): Message => ({ role: "user", content: [{ text }] })
