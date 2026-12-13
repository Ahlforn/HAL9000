import assert from "node:assert/strict";
import test from "node:test";
import type { ChatBackend, ChatMessage } from "../src/backends/types";
import { clearHistory, getHalResponse } from "../src/hal";

/** Records what each call receives. Replies are held until released when `hold` is set. */
function fakeBackend() {
  const calls: ChatMessage[][] = [];
  const held: ((reply: string) => void)[] = [];
  const state = { hold: false, failNext: undefined as Error | undefined };
  const backend: ChatBackend = {
    name: "Fake",
    respond(messages) {
      calls.push(messages.map((message) => ({ ...message })));
      if (state.failNext) {
        const error = state.failNext;
        state.failNext = undefined;
        return Promise.reject(error);
      }
      if (state.hold) return new Promise((resolve) => held.push(resolve));
      return Promise.resolve(`reply ${calls.length}`);
    },
  };
  return { backend, calls, held, state };
}

const roles = (messages: ChatMessage[]) => messages.map((message) => message.role);

test("prefixes the user's name", async () => {
  const { backend, calls } = fakeBackend();
  const reply = await getHalResponse("name", "Hello", backend, "Dave");
  assert.equal(reply, "reply 1");
  assert.deepEqual(calls[0], [{ role: "user", content: "[User's name: Dave]\nHello" }]);
});

test("remembers earlier turns", async () => {
  const { backend, calls } = fakeBackend();
  await getHalResponse("memory", "one", backend, "Dave");
  await getHalResponse("memory", "two", backend, "Dave");
  assert.deepEqual(roles(calls[1]), ["user", "assistant", "user"]);
  assert.equal(calls[1][1].content, "reply 1");
});

test("does not save a failed turn", async () => {
  const { backend, calls, state } = fakeBackend();
  await getHalResponse("failure", "one", backend, "Dave");
  const error = new Error("offline");
  state.failNext = error;
  await assert.rejects(getHalResponse("failure", "two", backend, "Dave"), error);
  await getHalResponse("failure", "three", backend, "Dave");
  assert.deepEqual(roles(calls[2]), ["user", "assistant", "user"]);
  assert.match(calls[2][2].content, /three$/);
});

test("caps stored history at 40 messages", async () => {
  const { backend, calls } = fakeBackend();
  for (let turn = 1; turn <= 26; turn++) {
    await getHalResponse("cap", `m${turn}`, backend, "Dave");
  }
  assert.equal(calls[25].length, 41);
  assert.match(calls[25][0].content, /\nm6$/);
});

test("reset during a request drops older history", async () => {
  const { backend, calls, held, state } = fakeBackend();
  await getHalResponse("reset", "old", backend, "Dave");
  state.hold = true;
  const pending = getHalResponse("reset", "during", backend, "Dave");
  clearHistory("reset");
  held[0]("held reply");
  await pending;
  state.hold = false;
  await getHalResponse("reset", "after", backend, "Dave");
  assert.deepEqual(roles(calls[2]), ["user", "assistant", "user"]);
  assert.match(calls[2][0].content, /during$/);
});

test("overlapping requests keep roles alternating", async () => {
  const { backend, calls, held, state } = fakeBackend();
  state.hold = true;
  const first = getHalResponse("overlap", "first", backend, "Dave");
  const second = getHalResponse("overlap", "second", backend, "Frank");
  held[1]("to Frank");
  await second;
  held[0]("to Dave");
  await first;
  state.hold = false;
  await getHalResponse("overlap", "third", backend, "Dave");
  assert.deepEqual(roles(calls[2]), ["user", "assistant", "user", "assistant", "user"]);
});
