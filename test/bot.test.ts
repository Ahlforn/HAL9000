import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { ChannelType, Client, Events, type Message } from "discord.js";
import type { ChatBackend } from "../src/backends/types";
import { createBot } from "../src/bot";

const backend: ChatBackend = { name: "Fake", respond: async () => "I am ready." };

/** Sends HAL a direct message that can no longer be replied to, as when it was deleted. */
async function sendUnanswerableMessage(t: TestContext, content: string) {
  t.mock.method(Client.prototype, "login", async () => "");
  const log = t.mock.method(console, "error", () => {});
  const unhandled: unknown[] = [];
  const onUnhandled = (error: unknown) => unhandled.push(error);
  process.on("unhandledRejection", onUnhandled);
  t.after(() => process.off("unhandledRejection", onUnhandled));

  const client = createBot(backend);
  t.after(() => client.destroy());
  const failure = new Error("Unknown message");
  client.emit(Events.MessageCreate, {
    author: { bot: false, displayName: "Dave" },
    channel: { type: ChannelType.DM, sendTyping: async () => {} },
    channelId: `bot-${content}`,
    content,
    guild: null,
    member: null,
    reply: async () => {
      throw failure;
    },
  } as unknown as Message);
  for (let i = 0; i < 5; i++) await setImmediate();

  return { unhandled, failure, logged: log.mock.calls.flatMap((call) => call.arguments) };
}

test("survives when neither the reply nor the error message can be sent", async (t) => {
  const { unhandled, failure, logged } = await sendUnanswerableMessage(t, "Hello");
  assert.deepEqual(unhandled, []);
  assert.ok(logged.includes(failure));
});

test("survives when the greeting cannot be sent", async (t) => {
  const { unhandled, failure, logged } = await sendUnanswerableMessage(t, "");
  assert.deepEqual(unhandled, []);
  assert.ok(logged.includes(failure));
});
