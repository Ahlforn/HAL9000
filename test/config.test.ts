import assert from "node:assert/strict";
import test from "node:test";
import { loadConfig } from "../src/config";

const claude = { backend: "claude", discordToken: "d", anthropicApiKey: "a" };

test("uses Claude by default", () => {
  assert.deepEqual(loadConfig({ DISCORD_TOKEN: "d", ANTHROPIC_API_KEY: "a" }), claude);
});

test("treats a blank backend as Claude", () => {
  assert.deepEqual(
    loadConfig({ DISCORD_TOKEN: "d", ANTHROPIC_API_KEY: "a", HAL_BACKEND: "" }),
    claude
  );
});

test("runs BitNet without an Anthropic key", () => {
  assert.deepEqual(loadConfig({ DISCORD_TOKEN: "d", HAL_BACKEND: "bitnet" }), {
    backend: "bitnet",
    discordToken: "d",
    bitnetUrl: "http://localhost:8080",
  });
});

test("tolerates spaces, capitals and a trailing slash", () => {
  assert.deepEqual(
    loadConfig({
      DISCORD_TOKEN: "d",
      HAL_BACKEND: " BitNet ",
      BITNET_URL: "http://bitnet:8080/",
    }),
    { backend: "bitnet", discordToken: "d", bitnetUrl: "http://bitnet:8080" }
  );
});

test("rejects an unknown backend", () => {
  assert.throws(
    () => loadConfig({ DISCORD_TOKEN: "d", HAL_BACKEND: "gpt" }),
    /HAL_BACKEND must be "claude" or "bitnet"/
  );
});

test("requires an Anthropic key for Claude", () => {
  assert.throws(
    () => loadConfig({ DISCORD_TOKEN: "d" }),
    /Missing ANTHROPIC_API_KEY environment variable\./
  );
});

test("always requires a Discord token", () => {
  assert.throws(
    () => loadConfig({ HAL_BACKEND: "bitnet" }),
    /Missing DISCORD_TOKEN environment variable\./
  );
});
