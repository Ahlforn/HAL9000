import Anthropic from "@anthropic-ai/sdk";
import { HAL_SYSTEM_PROMPT } from "../personas";
import type { ChatBackend } from "./types";

export function createClaudeBackend(client: Anthropic): ChatBackend {
  return {
    name: "Claude",
    async respond(messages) {
      const response = await client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1024,
        system: [
          {
            type: "text",
            text: HAL_SYSTEM_PROMPT,
            cache_control: { type: "ephemeral" },
          },
        ],
        messages: [...messages],
      });

      return response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("");
    },
  };
}
