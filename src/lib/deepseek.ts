// Minimal DeepSeek client (OpenAI-compatible chat completions API).
// The key stays on the server: set DEEPSEEK_API_KEY in the environment.

import "server-only";

export type LlmMessage = { role: "system" | "user" | "assistant"; content: string };

export class LlmUnavailableError extends Error {}

const BASE_URL = process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com";
const MODEL = process.env.DEEPSEEK_MODEL ?? "deepseek-chat";

export function llmConfigured(): boolean {
  return !!process.env.DEEPSEEK_API_KEY;
}

/** Ask the model for a JSON object. The prompt must mention "json" (DeepSeek JSON mode requires it). */
export async function chatJson<T>(messages: LlmMessage[], opts: { maxTokens?: number } = {}): Promise<T> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new LlmUnavailableError("DEEPSEEK_API_KEY is not set.");

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: 0.3,
      max_tokens: opts.maxTokens ?? 1200,
      response_format: { type: "json_object" },
      stream: false,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new LlmUnavailableError(`DeepSeek returned ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new LlmUnavailableError("DeepSeek returned an empty answer.");
  try {
    return JSON.parse(content) as T;
  } catch {
    throw new LlmUnavailableError("DeepSeek returned invalid JSON.");
  }
}
