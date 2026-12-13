import assert from "node:assert/strict";
import test from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { createClaudeBackend } from "../src/backends/claude";
import { HAL_SYSTEM_PROMPT } from "../src/personas";

test("sends the same request as before", async () => {
  let sent: unknown;
  const client = {
    messages: {
      create: async (request: unknown) => {
        sent = request;
        return {
          content: [
            { type: "text", text: "I am " },
            { type: "text", text: "ready." },
          ],
        };
      },
    },
  } as unknown as Anthropic;

  const reply = await createClaudeBackend(client).respond([
    { role: "user", content: "Hello" },
  ]);

  assert.equal(reply, "I am ready.");
  assert.deepEqual(sent, {
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    system: [
      { type: "text", text: HAL_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: "Hello" }],
  });
});

test("rejects an empty reply", async () => {
  const client = {
    messages: { create: async () => ({ content: [] }) },
  } as unknown as Anthropic;

  await assert.rejects(
    createClaudeBackend(client).respond([{ role: "user", content: "Hello" }]),
    /empty reply/
  );
});
