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

      const reply = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("");
      // The API rejects a history that contains an empty message.
      if (!reply.trim()) throw new Error("Claude returned an empty reply");
      return reply;
    },
  };
}
