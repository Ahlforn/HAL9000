import { HAL_COMPACT_PROMPT } from "../personas";
import { cleanReply } from "./cleanReply";
import type { ChatBackend, ChatMessage } from "./types";

const CONTEXT_TOKENS = 4096;
const MAX_REPLY_TOKENS = 512;
const MAX_PROMPT_TOKENS = CONTEXT_TOKENS - MAX_REPLY_TOKENS;

interface TokenCount {
  input_tokens: number;
}

interface ChatCompletion {
  choices: { message: { content: string | null } }[];
}

export function createBitNetBackend({
  url,
  timeoutMs = 120_000,
}: {
  url: string;
  timeoutMs?: number;
}): ChatBackend {
  async function post<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
    const response = await fetch(`${url}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) {
      throw new Error(`BitNet returned HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  }

  /** Adds the persona and drops the oldest turns until the prompt fits. */
  async function fitPrompt(messages: readonly ChatMessage[], signal: AbortSignal) {
    for (let start = 0; start < messages.length; start += 2) {
      const prompt = [
        { role: "system", content: HAL_COMPACT_PROMPT },
        ...messages.slice(start),
      ];
      const { input_tokens } = await post<TokenCount>(
        "/v1/chat/completions/input_tokens",
        { messages: prompt },
        signal
      );
      if (input_tokens <= MAX_PROMPT_TOKENS) return prompt;
    }
    throw new Error("Message does not fit in the BitNet context window");
  }

  return {
    name: "BitNet",
    async respond(messages) {
      // One deadline for the whole reply, including time queued on the server.
      const signal = AbortSignal.timeout(timeoutMs);

      const completion = await post<ChatCompletion>(
        "/v1/chat/completions",
        {
          messages: await fitPrompt(messages, signal),
          max_tokens: MAX_REPLY_TOKENS,
          temperature: 0.6,
          top_p: 0.9,
        },
        signal
      );

      const reply = cleanReply(completion.choices[0]?.message.content ?? "");
      if (!reply) throw new Error("BitNet returned an empty reply");
      return reply;
    },
  };
}
