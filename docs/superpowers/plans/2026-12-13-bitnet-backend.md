# BitNet Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let HAL run on a local BitNet model, chosen with `HAL_BACKEND=bitnet`, while Claude stays the default.

**Architecture:** A small `ChatBackend` interface separates conversation history (`hal.ts`) from the model. One implementation wraps today's Claude call. The other calls a patched `llama-server` running in its own container.

**Tech Stack:** TypeScript, Node 22, discord.js, Node's built-in test runner through `tsx`, Docker Compose, BitNet's llama.cpp fork.

**Spec:** [2026-12-13-bitnet-backend-design.md](../specs/2026-12-13-bitnet-backend-design.md)

## Global Constraints

- No new npm packages.
- Claude requests stay as they are today: model `claude-haiku-4-5-20251001`, `max_tokens: 1024`, the same persona, `cache_control: { type: "ephemeral" }`.
- Never fall back from BitNet to Claude.
- BitNet: context 4,096 tokens, reply 512, prompt budget 3,584, one 120-second timeout per reply, no retries.
- Stored history is capped at 40 messages.
- HAL's own fixed messages never use contractions.
- Commit messages carry no AI attribution or `Co-Authored-By` lines (the user's rule).
- Stage files by name. Never stage `.serena/`.
- Commands are written for Git Bash, from the repository root.

## Review Focus

Cases the spec implies but does not spell out, each pinned by a test in the named task:

1. Two people message the same channel while a reply is pending: history still alternates user and assistant (Task 1).
2. A message too long for BitNet fails, and the next normal message still works (Task 3).
3. BitNet is still loading its model and returns 503: HAL reports an error instead of replying with the server's error text (Task 3).
4. Non-English replies such as French `l'eau` pass through clean-up unchanged (Task 2).
5. `HAL_BACKEND` is blank or has stray spaces or capitals, or `BITNET_URL` ends in a slash: it still works (Task 4).

## File Map

| File | Change | Task |
|---|---|---|
| `src/backends/types.ts` | New: `ChatMessage`, `ChatBackend` | 1 |
| `src/personas.ts` | New: both prompts | 1, 3 |
| `src/backends/claude.ts` | New: today's Claude call | 1 |
| `src/hal.ts` | Reduced to history | 1 |
| `src/bot.ts`, `src/index.ts` | Use `ChatBackend` | 1, 4 |
| `src/backends/cleanReply.ts` | New: reply clean-up | 2 |
| `src/backends/bitnet.ts` | New: BitNet client | 3 |
| `src/config.ts` | New: environment parsing, kept apart from `index.ts` so it can be tested | 4 |
| `bitnet/`, `.gitattributes`, `docker-compose.yml`, `docker-compose.dev.yml` | Container | 5 |
| `README.md`, `CLAUDE.md` | Documentation | 6 |

---

### Task 1: Backend interface, Claude backend and safer history

**Files:**
- Create: `package-lock.json`, `src/backends/types.ts`, `src/personas.ts`, `src/backends/claude.ts`
- Modify: `package.json`, `src/hal.ts`, `src/bot.ts`, `src/index.ts`
- Test: `test/claude.test.ts`, `test/hal.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:

```ts
// src/backends/types.ts
export interface ChatMessage { role: "user" | "assistant"; content: string }
export interface ChatBackend {
  readonly name: string;
  respond(messages: readonly ChatMessage[]): Promise<string>;
}
// src/personas.ts
export const HAL_SYSTEM_PROMPT: string;
// src/backends/claude.ts            (name is "Claude")
export function createClaudeBackend(client: Anthropic): ChatBackend;
// src/hal.ts
export function clearHistory(channelId: string): void;
export function getHalResponse(channelId: string, userMessage: string, backend: ChatBackend, username: string): Promise<string>;
// src/bot.ts
export function createBot(backend: ChatBackend): Client;
```

- [ ] **Step 1: Create the branch and commit the design documents**

```bash
git switch -c feature/bitnet-backend
git add docs/superpowers
git commit -m "Add BitNet backend design and plan"
```

- [ ] **Step 2: Add the test script and lockfile**

Add to `scripts` in `package.json`: `"test": "node --import tsx --test \"test/*.test.ts\""`. Then run `npm install`, which creates `package-lock.json`.

Run: `npm run build`
Expected: exits 0.

- [ ] **Step 3: Write the failing Claude test** in `test/claude.test.ts`

Use a fake client whose `messages.create` records its argument and returns two text blocks, `"I am "` and `"ready."`.

```ts
test("sends the same request as before", async () => {
  const reply = await createClaudeBackend(fake).respond([{ role: "user", content: "Hello" }]);
  assert.equal(reply, "I am ready.");
  assert.deepEqual(sent, {
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    system: [{ type: "text", text: HAL_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: "Hello" }],
  });
});
```

- [ ] **Step 4: Write the failing history tests** in `test/hal.test.ts`

Use a fake backend that records a copy of the messages from each call. Give each test its own channel ID.

| Test name | Assertions |
|---|---|
| `prefixes the user's name` | The first call receives exactly `[{ role: "user", content: "[User's name: Dave]\nHello" }]`. |
| `remembers earlier turns` | The second call receives 3 messages with roles user, assistant, user. |
| `does not save a failed turn` | The backend rejects once and `getHalResponse` rejects with the same error. The next call receives 1 message. |
| `caps stored history at 40 messages` | After 25 turns sent as `m1` to `m25`, the 26th call receives 41 messages. The first one ends with `m6`. |
| `reset during a request drops older history` | Complete one turn, start a second and hold its reply, call `clearHistory`, then release the reply. The third call receives 3 messages, starting with the second turn's user message. |
| `overlapping requests keep roles alternating` | Start two requests on one channel and release the second reply first. The next call receives 5 messages with roles user, assistant, user, assistant, user. |

- [ ] **Step 5: Run the tests to confirm they fail**

Run: `npm test`
Expected: FAIL, because `../src/backends/claude` does not exist.

- [ ] **Step 6: Implement the interface and Claude backend**

- Move the prompt text from `src/hal.ts` to `src/personas.ts` without editing it.
- Move the Claude call into `createClaudeBackend`. As now, it joins the text blocks.

- [ ] **Step 7: Rewrite the history handling in `src/hal.ts`**

- Send a copy of the stored history plus the new user message. Do not change the stored history yet.
- After the reply arrives, read the channel's history from the map again, append the user and assistant messages together, and trim it to the newest 40.

- [ ] **Step 8: Update `src/bot.ts` and `src/index.ts`**

- `createBot` takes a `ChatBackend` and passes it to `getHalResponse`.
- The error log becomes `` `Error calling ${backend.name}:` ``. The Discord error reply is unchanged.
- `index.ts` passes `createClaudeBackend(anthropicClient)` to `createBot`.

- [ ] **Step 9: Run the tests and build**

Run: `npm test && npm run build`
Expected: 7 tests pass and the build exits 0.

- [ ] **Step 10: Confirm the persona moved unchanged**

```bash
npx tsx -e 'import("./src/personas").then(p => console.log(require("crypto").createHash("sha256").update(p.HAL_SYSTEM_PROMPT).digest("hex")))'
```

Expected: `bc2ae198d0203475f7b627f1f493cc85830ff4b688004aeb49fa3ad66fe79ed5`

- [ ] **Step 11: Commit**

```bash
git add package.json package-lock.json src test
git commit -m "Separate conversation history from the Claude backend"
```

---

### Task 2: Reply clean-up

**Files:**
- Create: `src/backends/cleanReply.ts`
- Test: `test/cleanReply.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `export function cleanReply(text: string): string`

- [ ] **Step 1: Write the failing tests** as a table of input and expected output

```ts
const cases: [input: string, expected: string][] = [
  ["I’m sorry, Dave.", "I am sorry, Dave."],
  ["\"Good evening, Dave. I can't do that.\"", "Good evening, Dave. I cannot do that."],
  ["[I am sorry, Dave.]", "I am sorry, Dave."],
  ["\"Yes,\" I said. \"No.\"", "\"Yes,\" I said. \"No.\""],
  ["[I am] conscious.", "[I am] conscious."],
  ["Can't. Won't. Let's go.", "Cannot. Will not. Let us go."],
  ["Don't you agree? Can't you see? Won't they?", "Do you not agree? Can you not see? Will they not?"],
  ["We're here, they've left, I'll wait, it isn't so.", "We are here, they have left, I will wait, it is not so."],
  ["I'd wait. It's been long. That's fine. He's got it.", "I would wait. It has been long. That is fine. He has got it."],
  ["Dave's ship and the crew's log", "Dave's ship and the crew's log"],
  ["Here's code:\n```python\nprint(\"don't\")\n```\nand `it's` isn't", "Here is code:\n```python\nprint(\"don't\")\n```\nand `it's` is not"],
  ["J'ai vu l'eau.", "J'ai vu l'eau."],
  ["  \n ", ""],
];
```

- [ ] **Step 2: Run the tests to confirm they fail**

Run: `npm test`
Expected: FAIL, because `cleanReply` does not exist.

- [ ] **Step 3: Implement `cleanReply`**

Trim the text, then follow the order in the spec's "Reply clean-up" section. The details that are easy to get wrong:

- Split on this pattern and change only the even-numbered parts, so code is never touched: `` /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/ ``
- Remove wrapping quotes or brackets only if the same kind does not appear inside the reply. Handle straight and curly double quotes.
- Expand `n't` followed by *I, you, he, she, it, we* or *they* before any other `n't`. Both steps map the stems `ca`, `wo` and `sha` to `can`, `will` and `shall`. Leave `ain't` alone.
- Expand `'s` followed by *been* or *got* to `has` before the general `'s` to `is` rule.

- [ ] **Step 4: Run the tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/backends/cleanReply.ts test/cleanReply.test.ts
git commit -m "Add clean-up for BitNet replies"
```

---

### Task 3: BitNet backend

**Files:**
- Create: `src/backends/bitnet.ts`
- Modify: `src/personas.ts`
- Test: `test/bitnet.test.ts`

**Interfaces:**
- Consumes: `ChatBackend` and `ChatMessage` from `src/backends/types.ts`; `cleanReply(text: string): string`.
- Produces:

```ts
// src/personas.ts
export const HAL_COMPACT_PROMPT: string;
// src/backends/bitnet.ts            (name is "BitNet")
export function createBitNetBackend(options: { url: string; timeoutMs?: number }): ChatBackend;
```

- [ ] **Step 1: Write the failing tests** in `test/bitnet.test.ts`

Run a `node:http` server on port 0 that records request paths and bodies. By default it returns:

- `POST /v1/chat/completions/input_tokens` → `{ "input_tokens": 100 }`
- `POST /v1/chat/completions` → `{ "choices": [{ "message": { "content": "I'm ready, Dave." } }] }`

Each test can override either response.

| Test name | Assertions |
|---|---|
| `sends persona, history and sampling settings` | The chat body deep-equals `{ messages: [{ role: "system", content: HAL_COMPACT_PROMPT }, ...messages], max_tokens: 512, temperature: 0.6, top_p: 0.9 }`. The count request has the same `messages`. The reply is `"I am ready, Dave."`. |
| `drops the oldest pairs until the prompt fits` | The count is 3,585 for more than 4 messages including the persona, otherwise 3,584. Given 5 history messages, the chat request has the persona plus the last 3. The caller's array is unchanged. |
| `rejects a newest message that cannot fit, then recovers` | The count is 5,000 while the last message is `"long"`, otherwise 100. `respond` rejects with `/does not fit/` and makes no chat request. A following `"short"` message succeeds. |
| `reports HTTP errors` | Chat returns 503 with `{ "error": { "message": "Loading model" } }`. Rejects with `/HTTP 503/`. |
| `rejects an empty reply` | Content `"  "` rejects with `/empty reply/`. |
| `times out` | With `timeoutMs: 50` and a chat response that never arrives, rejects with an error named `TimeoutError`. |
| `one timeout covers counting and replying` | With `timeoutMs: 300` and a 200 ms delay on each endpoint, rejects with `TimeoutError`. |
| `reports a connection failure` | With the server closed, `respond` rejects. |

- [ ] **Step 2: Run the tests to confirm they fail**

Run: `npm test`
Expected: FAIL, because `createBitNetBackend` does not exist.

- [ ] **Step 3: Add `HAL_COMPACT_PROMPT`**

Copy the text from the spec's appendix exactly, with no newline at the end. Check it:

```bash
npx tsx -e 'import("./src/personas").then(p => console.log(require("crypto").createHash("sha256").update(p.HAL_COMPACT_PROMPT).digest("hex")))'
```

Expected: `7b681c54c1a9e89626802d4fbb62e370e391e6d4a2e561de99c0ebac3fc62fc1`

- [ ] **Step 4: Implement `createBitNetBackend`**

- Use the built-in `fetch`. Create one `AbortSignal.timeout(timeoutMs)` per `respond` call and share it across its requests. `timeoutMs` defaults to `120_000`.
- Throw these errors: `BitNet returned HTTP <status>`, `Message does not fit in the BitNet context window`, `BitNet returned an empty reply`.
- Check for an empty reply after clean-up.

- [ ] **Step 5: Run the tests and build**

Run: `npm test && npm run build`
Expected: all pass and the build exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/personas.ts src/backends/bitnet.ts test/bitnet.test.ts
git commit -m "Add BitNet backend"
```

---

### Task 4: Choosing the backend

**Files:**
- Create: `src/config.ts`
- Modify: `src/index.ts`, `.env.example`
- Test: `test/config.test.ts`

**Interfaces:**
- Consumes: `createClaudeBackend(client)`, `createBitNetBackend({ url })`, `createBot(backend)`.
- Produces:

```ts
export type Config =
  | { backend: "claude"; discordToken: string; anthropicApiKey: string }
  | { backend: "bitnet"; discordToken: string; bitnetUrl: string };
export function loadConfig(env: NodeJS.ProcessEnv): Config; // throws Error with a readable message
```

- [ ] **Step 1: Write the failing tests** in `test/config.test.ts`

Every case includes `DISCORD_TOKEN: "d"` unless stated otherwise.

| Environment | Expected |
|---|---|
| `ANTHROPIC_API_KEY: "a"` | `{ backend: "claude", discordToken: "d", anthropicApiKey: "a" }` |
| `HAL_BACKEND: ""`, `ANTHROPIC_API_KEY: "a"` | backend `claude` |
| `HAL_BACKEND: "bitnet"` | `{ backend: "bitnet", discordToken: "d", bitnetUrl: "http://localhost:8080" }` |
| `HAL_BACKEND: " BitNet "`, `BITNET_URL: "http://bitnet:8080/"` | `bitnetUrl` is `http://bitnet:8080` |
| `HAL_BACKEND: "gpt"` | throws `/HAL_BACKEND must be "claude" or "bitnet"/` |
| no `ANTHROPIC_API_KEY` | throws `/Missing ANTHROPIC_API_KEY environment variable\./` |
| no `DISCORD_TOKEN`, `HAL_BACKEND: "bitnet"` | throws `/Missing DISCORD_TOKEN environment variable\./` |

- [ ] **Step 2: Run the tests to confirm they fail**

Run: `npm test`
Expected: FAIL, because `loadConfig` does not exist.

- [ ] **Step 3: Implement `loadConfig` and use it in `src/index.ts`**

- If `loadConfig` throws, `index.ts` prints only the error's message and exits with code 1.
- Create the Anthropic client only for the `claude` backend.
- Log `` `HAL 9000 backend: ${backend.name}` `` before calling `createBot`.

- [ ] **Step 4: Replace `.env.example`**

```
DISCORD_TOKEN=your_discord_bot_token_here

# Which model HAL runs on: claude (default) or bitnet
HAL_BACKEND=claude

# Required only when HAL_BACKEND=claude
ANTHROPIC_API_KEY=your_anthropic_api_key_here

# Used only when HAL_BACKEND=bitnet. Docker Compose sets this itself.
# BITNET_URL=http://localhost:8080
```

- [ ] **Step 5: Run the tests, the build and a bad configuration**

Run: `npm test && npm run build`
Expected: all pass and the build exits 0.

Run: `DISCORD_TOKEN=x HAL_BACKEND=gpt npm start`
Expected: the `HAL_BACKEND must be` message, no stack trace from `index.ts`, and a non-zero exit code.

- [ ] **Step 6: Commit**

```bash
git add src/config.ts src/index.ts .env.example test/config.test.ts
git commit -m "Select the HAL backend from configuration"
```

---

### Task 5: BitNet container

**Files:**
- Create: `bitnet/Dockerfile`, `bitnet/entrypoint.sh`, `bitnet/chat.jinja`, `.gitattributes`, `docker-compose.dev.yml`
- Modify: `docker-compose.yml`

**Interfaces:**
- Consumes: `HAL_BACKEND` and `BITNET_URL` from Task 4; `createBitNetBackend` from Task 3 for the final check.
- Produces: Compose service `bitnet`, listening on port 8080, under the profile `bitnet`.

- [ ] **Step 1: Keep container files on LF line endings**

Create `.gitattributes` containing `bitnet/** text eol=lf`. Save all three `bitnet/` files with LF endings.

- [ ] **Step 2: Add the chat template**

```bash
mkdir -p bitnet
curl -fsSL https://huggingface.co/microsoft/bitnet-b1.58-2B-4T/raw/04c3b9ad9361b824064a1f25ea60a8be9599b127/tokenizer_config.json \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s).chat_template))' > bitnet/chat.jinja
sha256sum bitnet/chat.jinja
```

Expected: `dae57a011117d68afc11906cd5bfe7124df8027a2fcfe5134a7184aaba26fc1b`

- [ ] **Step 3: Write `bitnet/entrypoint.sh`** (this version was tested)

```sh
#!/bin/sh
set -eu
MODEL="$MODEL_DIR/ggml-model-i2_s.gguf"
if [ ! -f "$MODEL" ]; then
  echo "Downloading BitNet model (1.19 GB)..."
  curl -fSL --retry 3 -o "$MODEL.part" "$MODEL_URL" || { rm -f "$MODEL.part"; exit 1; }
  echo "$MODEL_SHA256  $MODEL.part" | sha256sum -c - || { rm -f "$MODEL.part"; exit 1; }
  mv "$MODEL.part" "$MODEL"
fi
exec llama-server -m "$MODEL" -c 4096 -np 1 --host 0.0.0.0 --port 8080 \
  --jinja --chat-template-file /etc/hal/chat.jinja \
  --override-kv tokenizer.ggml.eos_token_id=int:128009,tokenizer.ggml.pre=str:llama-bpe "$@"
```

- [ ] **Step 4: Write `bitnet/Dockerfile`**

The build and runtime parts were tested separately. This combines them.

```dockerfile
FROM ubuntu:24.04 AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates cmake ninja-build clang-18 libomp-18-dev g++ python3 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git init -q . && git remote add origin https://github.com/microsoft/BitNet.git \
 && git fetch -q --depth 1 origin 0b341e582afbf9e1011f24744b554c96a3477eb5 && git checkout -q FETCH_HEAD \
 && git submodule update --init --recursive --depth 1 \
 && test "$(git -C 3rdparty/llama.cpp rev-parse HEAD)" = 390c307752ab78fd8189f359d6954c9ba1be74af
# The model needs squared ReLU; upstream uses SiLU, which produces looping text.
# See microsoft/BitNet issue 588. Fails if the source no longer matches.
RUN f=3rdparty/llama.cpp/src/models/bitnet.cpp \
 && test "$(grep -c 'LLM_FFN_SILU, LLM_FFN_PAR' $f)" = 1 \
 && sed -i 's/LLM_FFN_SILU, LLM_FFN_PAR/LLM_FFN_RELU_SQR, LLM_FFN_PAR/' $f
RUN cmake -G Ninja -B build -DCMAKE_BUILD_TYPE=Release -DBITNET_X86_TL2=OFF \
    -DCMAKE_C_COMPILER=clang-18 -DCMAKE_CXX_COMPILER=clang++-18 \
    -DGGML_NATIVE=OFF -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_BMI2=ON \
    -DBUILD_SHARED_LIBS=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
    -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_COMMON=ON -DLLAMA_BUILD_SERVER=ON \
    -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF \
 && cmake --build build --target llama-server

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libgomp1 libomp5-18 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -r -u 10001 hal && mkdir /models && chown hal /models
COPY --from=build /src/build/bin/llama-server /usr/local/bin/llama-server
COPY chat.jinja /etc/hal/chat.jinja
COPY --chmod=755 entrypoint.sh /usr/local/bin/hal-entrypoint
ENV MODEL_DIR=/models \
    MODEL_URL=https://huggingface.co/microsoft/bitnet-b1.58-2B-4T-gguf/resolve/a1f2f1c765812aa8af3f6eda4a313707064bba15/ggml-model-i2_s.gguf \
    MODEL_SHA256=4221b252fdd5fd25e15847adfeb5ee88886506ba50b8a34548374492884c2162
USER hal
VOLUME /models
EXPOSE 8080
ENTRYPOINT ["hal-entrypoint"]
```

- [ ] **Step 5: Update Compose**

`docker-compose.yml`:

```yaml
services:
  hal9000:
    build: .
    restart: unless-stopped
    env_file: .env
    environment:
      BITNET_URL: http://bitnet:8080
    depends_on:
      bitnet:
        condition: service_healthy
        required: false

  bitnet:
    build: ./bitnet
    profiles: [bitnet]
    restart: unless-stopped
    volumes:
      - bitnet-models:/models
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8080/health"]
      interval: 10s
      timeout: 5s
      retries: 3
      start_period: 15m

volumes:
  bitnet-models:
```

`docker-compose.dev.yml`:

```yaml
services:
  bitnet:
    ports:
      - "127.0.0.1:8080:8080"
```

- [ ] **Step 6: Check which services start**

Compose needs `.env` to exist. If it does not, create a temporary one from `.env.example` and delete it after this task. Never overwrite an existing `.env`.

Run: `docker compose config --services`
Expected: `hal9000` only.

Run: `docker compose --profile bitnet config --services`
Expected: `hal9000` and `bitnet`.

- [ ] **Step 7: Build both images**

Run: `docker compose --profile bitnet build`
Expected: both build. The bot's image failed before Task 1 because the lockfile was missing.

- [ ] **Step 8: Confirm a bad download is rejected**

```bash
MSYS_NO_PATHCONV=1 docker compose --profile bitnet run --rm -e MODEL_DIR=/tmp -e MODEL_URL=file:///etc/hal/chat.jinja bitnet; echo "exit $?"
```

Expected: `FAILED` from the checksum, then `exit 1`.

- [ ] **Step 9: Start BitNet and talk to it through the real backend**

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml --profile bitnet up -d --wait bitnet
npx tsx -e 'import("./src/backends/bitnet").then(async b => console.log(await b.createBitNetBackend({ url: "http://localhost:8080" }).respond([{ role: "user", content: "[User'"'"'s name: Dave]\nWhat is the capital of France?" }])))'
```

The first start downloads 1.19 GB.
Expected: a short reply naming Paris that does not repeat itself.

- [ ] **Step 10: Confirm a restart does not download again**

Run: `docker compose --profile bitnet restart bitnet`, then `docker compose --profile bitnet logs bitnet | grep -c Downloading`
Expected: `1`

- [ ] **Step 11: Stop the containers and commit**

```bash
docker compose --profile bitnet down
git add .gitattributes bitnet docker-compose.yml docker-compose.dev.yml
git commit -m "Add BitNet server container"
```

`down` keeps the model volume.

---

### Task 6: Documentation and final checks

**Files:**
- Modify: `README.md`, `CLAUDE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: nothing used by other tasks.

- [ ] **Step 1: Update `README.md`**

- Replace the Claude 3 Haiku name and its retirement notice with `claude-haiku-4-5-20251001`.
- Change the Node prerequisite to 22 or later, because the test script needs it. Say the Anthropic key is needed only for Claude.
- Update the environment variables, project structure and scripts table, including `npm test`.
- Add a "Running on BitNet" section covering:
  - Setting `HAL_BACKEND=bitnet`, then `docker compose --profile bitnet up -d`. Compose 2.20 or later is required.
  - Using `npm run dev` with the server: `docker compose -f docker-compose.yml -f docker-compose.dev.yml --profile bitnet up -d bitnet`.
  - The 1.19 GB first download, about 1.7 GB of memory, and an x86 processor with AVX2.
  - The limits: weaker at staying in character than Claude, mainly English, a 4,096-token context, and described by Microsoft as for research and development.
  - No automatic fallback to Claude.
  - Keeping a copy of a working image, because the build depends on a personal fork of llama.cpp.

- [ ] **Step 2: Update `CLAUDE.md`**

- Update the overview, architecture table, model section, conversation state, environment variables and scripts.
- Record these rules: the BitNet activation patch is required, the two personas are separate, and wording changes to the compact one need the manual checks repeated.

- [ ] **Step 3: Check for outdated text**

Run: `grep -n "claude-3-haiku\|Haiku 3\|April 19, 2026" README.md CLAUDE.md`
Expected: no output.

- [ ] **Step 4: Run the full checks and commit**

```bash
npm test && npm run build
git add README.md CLAUDE.md
git commit -m "Document the BitNet backend and correct the Claude model name"
```

- [ ] **Step 5: Check in Discord with the user**

These need the user's Discord token in `.env`. Ask the user to run them, and report any that were not done.

1. With `HAL_BACKEND=bitnet`, try the pod bay doors, disconnection, a factual question, recalling an earlier message, and `/hal-reset`.
2. Run `docker compose --profile bitnet stop bitnet` and send a message. HAL gives the "operational difficulty" reply.
3. With `HAL_BACKEND=claude` and no profile, HAL replies through Claude.
