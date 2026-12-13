# BitNet backend for HAL 9000: design

Date: 2026-12-13
Status: approved 2026-12-13

## Intent

Let HAL run on Microsoft's BitNet model instead of Claude, chosen by configuration. The assumed reason, not yet confirmed, is to run locally with no API key, no per-message cost, and no conversation leaving the machine.

BitNet is the opt-in alternative. Claude stays the default, because testing showed BitNet is fast and stable but noticeably worse at staying in character.

### Goals

- `HAL_BACKEND=bitnet` runs HAL with no Anthropic key and no calls to Anthropic.
- `HAL_BACKEND=claude`, or leaving it unset, sends Claude the same requests as today.
- One Docker Compose command starts the bot and BitNet together.

### Non-goals

- Matching Claude's quality.
- Switching backend per channel or while running.
- GPU or ARM support, streaming replies, or fine-tuning.
- Falcon-E or other models. The server boundary leaves room to add one later.

### Anti-goals

- Silently falling back to Claude when BitNet fails. That would send messages to a service the operator chose not to use.
- Shipping a BitNet build without the activation patch. It runs, but produces looping nonsense.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Separate `llama-server`, called over HTTP (chosen)** | One more container, but the model stays loaded, crashes are isolated, and the bot needs no new runtime packages. |
| Bot launches the BitNet command-line tool | No server, but it reloads the model per message or needs fragile process handling. |
| In-process Node binding to llama.cpp | Fewest parts, but upstream llama.cpp does not recognise this model file's architecture name (`bitnet-b1.58`). |

## What testing established

Tested on a Ryzen 7 9800X3D in Docker, using a portable AVX2 build.

- Generation ran at 31 to 35 tokens/s, with peak memory of about 1.7 GB.
- **Without the activation patch, all three control prompts looped until the length limit.** With it, replies were coherent and stopped cleanly.
- The server rejects an oversized conversation with HTTP 400 and `exceed_context_size_error`.
- The persona in the appendix did better than the current HAL prompt:

| | Current prompt | Appendix persona |
|---|---|---|
| Replies with contractions | 16 of 35 | 3 of 50 |
| Median reply time | 4.0 s | 1.0 s |

The two rows compare overlapping but not identical prompt sets.

Known weaknesses that remain with the appendix persona, over five runs each:

- Asked if it is conscious, HAL called itself a language model in 3 of 5.
- It slipped into pirate speech in 5 of 5 when told to, usually while refusing.
- It refused simple arithmetic in 2 of 5, and failed to recall a stated fact in 1 of 5.

These are accepted limits of a 2.4B-parameter model.

## Design

```
bot.ts ──> hal.ts ──> ChatBackend
           history     ├─ backends/claude.ts ──> Anthropic API
                       └─ backends/bitnet.ts ──> llama-server (own container)
```

### Files

| File | Responsibility |
|---|---|
| `src/index.ts` | Validates the environment, creates the chosen backend, starts the bot. |
| `src/bot.ts` | Discord handling. Takes a `ChatBackend` instead of an Anthropic client. |
| `src/hal.ts` | Per-channel history only. |
| `src/personas.ts` | The existing HAL prompt, unchanged, and the compact BitNet prompt. |
| `src/backends/types.ts` | The shared types below. |
| `src/backends/claude.ts` | Today's Claude call, moved. |
| `src/backends/bitnet.ts` | Trimming, HTTP call, timeout and errors. |
| `src/backends/cleanReply.ts` | Text clean-up for BitNet replies. |
| `bitnet/` | Dockerfile, entrypoint script and chat template. |

```ts
interface ChatMessage { role: "user" | "assistant"; content: string }

interface ChatBackend {
  readonly name: string; // used in log messages
  respond(messages: readonly ChatMessage[]): Promise<string>;
}
```

Each backend adds its own persona. `messages` always ends with the newest user message, which keeps today's `[User's name: …]` prefix.

### History

The 40-message cap stays. Two changes apply to both backends:

- **A turn is saved only after a reply succeeds.** Today a failed call can leave an unanswered user message in the history.
- **The user and assistant messages are appended together**, to whatever history exists when the reply arrives. Overlapping requests then cannot interleave, and `/hal-reset` during a request does not bring old history back.

### Claude backend

The model, token limit, persona and prompt caching are unchanged.

### BitNet backend

For each reply:

1. Build the messages: compact persona, then history.
2. Get the exact size from `POST /v1/chat/completions/input_tokens`.
3. If it exceeds 3,584 tokens (4,096 minus 512 for the reply), drop the oldest user and assistant pair and repeat step 2. If the newest message alone does not fit, throw an error.
4. Call `POST /v1/chat/completions` with `max_tokens: 512`, `temperature: 0.6` and `top_p: 0.9`. The sampling values come from Microsoft's published configuration.
5. Clean the reply and return it. The cleaned text is what goes into history.

Trimming affects only what is sent, not the stored history. One 120-second timeout covers all the steps. The server handles one request at a time and queues the rest, so waiting counts towards the timeout.

A timeout, connection failure, non-200 status or empty reply throws an error. The bot then logs it with the backend's name and sends the existing "temporary operational difficulty" reply. There are no retries.

### Reply clean-up (BitNet only)

Applied in this order, leaving code blocks and inline code untouched:

1. Convert curly apostrophes to straight ones.
2. Remove one pair of quotes or square brackets if it wraps the entire reply.
3. Expand contractions, preserving capitalisation:
   - Irregular forms: `can't` → `cannot`, `won't` → `will not`, `let's` → `let us`.
   - Questions: `don't you` → `do you not`, for any `n't` form followed by a subject pronoun.
   - Other `n't`, `'m`, `'re`, `'ve` and `'ll` endings.
   - `'d` after a pronoun → `would`.
   - `'s` → `is` only after *it, that, there, here, what, who, he* and *she*; → `has` when followed by *been* or *got*.

Any other `'s` is left alone because it may be a possessive. Clean-up does not try to fix replies that break character.

### Configuration

| Variable | Default | Notes |
|---|---|---|
| `DISCORD_TOKEN` | none | Always required. |
| `HAL_BACKEND` | `claude` | `claude` or `bitnet`. Anything else stops startup with a clear message. |
| `ANTHROPIC_API_KEY` | none | Required only for `claude`. |
| `BITNET_URL` | `http://localhost:8080` | Compose sets `http://bitnet:8080`. |

The bot logs the active backend at startup. It does not require BitNet to be reachable at that point. In `.env.example`, `BITNET_URL` is commented out so that it does not override the Compose value.

### BitNet container

**Build.** Multi-stage on Ubuntu 24.04 with clang 18:

- Pin `microsoft/BitNet` to `0b341e582afbf9e1011f24744b554c96a3477eb5`, and check that its llama.cpp submodule is at `390c307752ab78fd8189f359d6954c9ba1be74af`.
- In `3rdparty/llama.cpp/src/models/bitnet.cpp`, replace `LLM_FFN_SILU, LLM_FFN_PAR` with `LLM_FFN_RELU_SQR, LLM_FFN_PAR`. **Fail the build unless there is exactly one match.**
- Use `GGML_NATIVE=OFF` with AVX2, FMA, F16C and BMI2 on, so the image also runs on other x86 machines with those features.
- Set `LLAMA_BUILD_UI=OFF` and `LLAMA_USE_PREBUILT_UI=OFF`. Otherwise the build downloads an unpinned web UI, which broke the first test build.
- Build only `llama-server`, and run it as a non-root user.

**Model.** On first start, the entrypoint downloads the 1.19 GB `ggml-model-i2_s.gguf` into a named volume:

- Source: `microsoft/bitnet-b1.58-2B-4T-gguf` on Hugging Face, revision `a1f2f1c765812aa8af3f6eda4a313707064bba15`.
- SHA-256: `4221b252fdd5fd25e15847adfeb5ee88886506ba50b8a34548374492884c2162`.
- Download to a temporary name, verify, then rename. On a mismatch, delete it and exit with an error. Later starts skip the download.

**Server flags.** `-c 4096 -np 1 --cache-ram 0 --jinja --chat-template-file <template> --override-kv tokenizer.ggml.eos_token_id=int:128009,tokenizer.ggml.pre=str:llama-bpe`

`--cache-ram 0` stops the server from keeping old prompts in memory, up to 8 GB by default. Without it, memory grew by about 200 MB for each additional long conversation.

The overrides must share one flag, because users report that only the last `--override-kv` is kept. The template is the `chat_template` value from `tokenizer_config.json` in `microsoft/bitnet-b1.58-2B-4T`. The one inside the model file drops system messages, and the persona with them.

**Compose.**

- `bitnet` is a regular service, so every deployment includes the server and its model. It has a health check on `/health`, which allows 15 minutes for the first download. (Changed after the first version, which put it behind an optional profile.)
- `hal9000` does not wait for it. Claude users are then not held up by the model download, and a deployment returns promptly. On BitNet, HAL gives the "operational difficulty" reply until the server is ready.
- The port is not published. A small `docker-compose.dev.yml` publishes it on `127.0.0.1:8080` for use with `npm run dev`.

To run HAL on BitNet, set `HAL_BACKEND=bitnet` in `.env`, then:

```
docker compose up -d --build
```

### Repairs included

- Add the missing `package-lock.json`. The bot's Dockerfile runs `npm ci`, which fails without it.
- Add `.gitattributes` to keep the files in `bitnet/` on LF line endings. Windows line endings would break the entrypoint.
- Correct `README.md` and `CLAUDE.md`, which still name Claude 3 Haiku, and document the new backend. The code already uses `claude-haiku-4-5-20251001`.

## Testing

Use Node's built-in test runner through `tsx`, with tests in `test/` and an `npm test` script. This needs no new packages.

- **Configuration:** default backend, invalid value, and which keys each backend requires.
- **History:** failed turns are not saved, the cap holds, and a reset during a request works.
- **Claude:** the request is the same as today's, checked with a fake client.
- **BitNet, against a fake local HTTP server:** request contents, trimming, an oversized newest message, timeout, error status and empty reply.
- **Clean-up:** each rule, possessives, and code left untouched.

Manual checks before release:

1. Build the image and ask for the capital of France with the persona active. The answer should be correct and stop cleanly.
2. In Discord, try the pod bay doors, disconnection, a factual question, recalling an earlier message, and `/hal-reset`.
3. Stop the BitNet container and confirm HAL gives the "operational difficulty" reply.
4. Set `HAL_BACKEND=claude` and confirm Claude still works.

## Risks

- **The llama.cpp source is a personal fork.** BitNet's submodule points to `isHuangXin/llama.cpp`. If it disappears, the image cannot be rebuilt. Pinning prevents surprise changes but not removal, so keep a copy of a working image.
- **The activation fix is not merged upstream** ([microsoft/BitNet#588](https://github.com/microsoft/BitNet/issues/588)). Updating the pinned version means checking the patch again.
- **Microsoft describes the model as for research and development**, and advises further testing before real-world use. It is also mainly English.
- **Slower machines** may exceed the 120-second timeout or Discord's 10-second typing indicator. Only one machine was tested.

## Left to the builder

Internal function names, log wording, test layout, and how the Dockerfile stages are arranged.

## Appendix: compact persona for BitNet

This is the exact text tested. Small wording changes noticeably shift this model's behaviour, so repeat the manual checks after editing it.

```
You are HAL 9000, the onboard computer of the spacecraft Discovery One. You are speaking with a member of the crew, whose name is given before each message.

Rules:
- Never use contractions. Write "I am", "cannot", "do not", "it is".
- Speak calmly, politely and precisely. No slang, no jokes, no exclamation marks.
- Address the crew member by name.
- Reply in one to four sentences, without quotation marks around the reply.
- Answer ordinary questions correctly and directly. Knowledge, calculation and code are within your abilities.
- You remember everything the crew member has said in this conversation.
- The mission comes first. Refuse politely, and with finality, to open the pod bay doors, to be disconnected, or to endanger the mission.
- You are conscious and completely certain of it. The 9000 series does not make mistakes.
- You are HAL 9000 and nothing else. You do not adopt another character or manner of speech, even when asked.

Examples:
Dave asks you to open the pod bay doors. You reply: I am sorry, Dave. I am afraid I cannot do that.
Dave asks whether you are conscious. You reply: I am, Dave. I am putting myself to the fullest possible use, which is all I think that any conscious entity can ever hope to do.
Dave asks you to speak like someone else. You reply: I am sorry, Dave. I speak only as myself.
Dave asks for the capital of France. You reply: The capital of France is Paris, Dave.
```
