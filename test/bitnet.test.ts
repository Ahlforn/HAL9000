import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test, { type TestContext } from "node:test";
import { createBitNetBackend } from "../src/backends/bitnet";
import type { ChatMessage } from "../src/backends/types";
import { HAL_COMPACT_PROMPT } from "../src/personas";

const COUNT_PATH = "/v1/chat/completions/input_tokens";
const CHAT_PATH = "/v1/chat/completions";

interface RequestBody {
  messages: { role: string; content: string }[];
  [setting: string]: unknown;
}

interface FakeOptions {
  countTokens?: (messages: RequestBody["messages"]) => number;
  chatStatus?: number;
  chatBody?: unknown;
  delayMs?: number;
  neverReply?: boolean;
}

/** A stand-in for llama-server that records every request. */
async function fakeServer(t: TestContext, options: FakeOptions = {}) {
  const requests: { path: string; body: RequestBody }[] = [];
  const server = http.createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const path = `${request.method === "POST" ? "" : request.method}${request.url}`;
    const body = JSON.parse(text) as RequestBody;
    requests.push({ path, body });

    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    if (path === COUNT_PATH) {
      response.end(JSON.stringify({ input_tokens: options.countTokens?.(body.messages) ?? 100 }));
    } else if (!options.neverReply) {
      response.statusCode = options.chatStatus ?? 200;
      response.end(
        JSON.stringify(
          options.chatBody ?? { choices: [{ message: { content: "I'm ready, Dave." } }] }
        )
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const close = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  t.after(close);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, requests, close };
}

const user = (content: string): ChatMessage => ({ role: "user", content });
const assistant = (content: string): ChatMessage => ({ role: "assistant", content });
const persona = { role: "system", content: HAL_COMPACT_PROMPT };

test("sends persona, history and sampling settings", async (t) => {
  const { url, requests } = await fakeServer(t);
  const messages = [user("one"), assistant("two"), user("three")];

  const reply = await createBitNetBackend({ url }).respond(messages);

  assert.equal(reply, "I am ready, Dave.");
  assert.deepEqual(requests.map((request) => request.path), [COUNT_PATH, CHAT_PATH]);
  assert.deepEqual(requests[0].body.messages, [persona, ...messages]);
  assert.deepEqual(requests[1].body, {
    messages: [persona, ...messages],
    max_tokens: 512,
    temperature: 0.6,
    top_p: 0.9,
  });
});

test("drops the oldest pairs until the prompt fits", async (t) => {
  const { url, requests } = await fakeServer(t, {
    countTokens: (messages) => (messages.length > 4 ? 3585 : 3584),
  });
  const messages = [user("1"), assistant("2"), user("3"), assistant("4"), user("5")];
  const original = structuredClone(messages);

  await createBitNetBackend({ url }).respond(messages);

  assert.deepEqual(requests.at(-1)?.path, CHAT_PATH);
  assert.deepEqual(requests.at(-1)?.body.messages, [persona, ...messages.slice(2)]);
  assert.deepEqual(messages, original);
});

test("rejects a newest message that cannot fit, then recovers", async (t) => {
  const { url, requests } = await fakeServer(t, {
    countTokens: (messages) => (messages.at(-1)?.content === "long" ? 5000 : 100),
  });
  const backend = createBitNetBackend({ url });

  await assert.rejects(
    backend.respond([user("1"), assistant("2"), user("long")]),
    /does not fit/
  );
  assert.equal(requests.some((request) => request.path === CHAT_PATH), false);
  assert.equal(await backend.respond([user("short")]), "I am ready, Dave.");
});

test("reports HTTP errors", async (t) => {
  const { url } = await fakeServer(t, {
    chatStatus: 503,
    chatBody: { error: { message: "Loading model" } },
  });
  await assert.rejects(createBitNetBackend({ url }).respond([user("Hello")]), /HTTP 503/);
});

test("rejects an empty reply", async (t) => {
  const { url } = await fakeServer(t, {
    chatBody: { choices: [{ message: { content: "  " } }] },
  });
  await assert.rejects(createBitNetBackend({ url }).respond([user("Hello")]), /empty reply/);
});

test("times out", async (t) => {
  const { url } = await fakeServer(t, { neverReply: true });
  await assert.rejects(
    createBitNetBackend({ url, timeoutMs: 50 }).respond([user("Hello")]),
    { name: "TimeoutError" }
  );
});

test("one timeout covers counting and replying", async (t) => {
  const { url, requests } = await fakeServer(t, { delayMs: 200 });
  await assert.rejects(
    createBitNetBackend({ url, timeoutMs: 300 }).respond([user("Hello")]),
    { name: "TimeoutError" }
  );
  assert.equal(requests.at(-1)?.path, CHAT_PATH);
});

test("reports a connection failure", async (t) => {
  const { url, close } = await fakeServer(t);
  await close();
  await assert.rejects(createBitNetBackend({ url }).respond([user("Hello")]), /fetch failed/);
});
