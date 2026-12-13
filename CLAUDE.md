# CLAUDE.md — HAL9000 Discord Bot

## Project Overview

A Discord bot that impersonates HAL 9000 from Stanley Kubrick's *2001: A Space Odyssey* (1968). Powered by the Anthropic API (`claude-haiku-4-5-20251001`) or, optionally, by a local BitNet server. Written in TypeScript, runs on Node.js.

## Architecture

Source files under `src/`:

| File | Responsibility |
|---|---|
| `src/index.ts` | Entry point. Loads the configuration, creates the chosen backend, calls `createBot()`. |
| `src/config.ts` | `loadConfig(env)`: reads and validates environment variables. |
| `src/bot.ts` | Discord client setup. Registers slash commands on ready. Handles `messageCreate` (respond to @mentions and DMs) and `interactionCreate` (`/hal-reset`). |
| `src/hal.ts` | Per-channel conversation history. Knows nothing about the model behind it. |
| `src/personas.ts` | The HAL 9000 system prompts: `HAL_SYSTEM_PROMPT` (Claude) and `HAL_COMPACT_PROMPT` (BitNet). |
| `src/backends/types.ts` | `ChatBackend` and `ChatMessage`, the boundary between history and model. |
| `src/backends/claude.ts` | Claude API call with prompt caching. |
| `src/backends/bitnet.ts` | BitNet server call: trims history to fit, applies the timeout, reports errors. |
| `src/backends/cleanReply.ts` | Expands contractions and removes wrapping quotes in BitNet replies. |

`bitnet/` holds the BitNet server image. The design and its reasoning are in `docs/superpowers/specs/2026-12-13-bitnet-backend-design.md`.

## Models

`HAL_BACKEND` selects the backend. Claude is the default. Never fall back from BitNet to Claude automatically: the operator chose not to send messages there.

**Claude:** `claude-haiku-4-5-20251001`, set in `src/backends/claude.ts`.

**BitNet:** BitNet-b1.58-2B-4T, served by `llama-server` from a pinned BitNet commit. When changing `bitnet/`:

- The activation patch in `bitnet/Dockerfile` (SiLU → squared ReLU) is required. Without it the model loops. See [microsoft/BitNet#588](https://github.com/microsoft/BitNet/issues/588).
- `bitnet/chat.jinja` is required. The template inside the model file ignores system messages, so HAL's persona would be lost.
- Both `--override-kv` values must stay in one flag.
- Files in `bitnet/` must keep LF line endings (see `.gitattributes`).

## Conversation State

Conversation history is kept in a `Map<string, ChatMessage[]>` keyed by Discord channel ID. History is capped at 40 messages (20 turns). A turn is stored only after the model replies, as a user and assistant pair. The `/hal-reset` slash command calls `clearHistory(channelId)` to wipe a channel's history.

History is in-memory only — it does not persist across process restarts.

BitNet's context is 4,096 tokens, with 512 reserved for the reply. Its backend drops the oldest turns from what it sends, without changing the stored history.

## Prompt Caching (Claude)

The HAL 9000 system prompt is large and static. It is sent with `cache_control: { type: "ephemeral" }` on every request. After the first call, subsequent calls in the same channel will show `cache_read_input_tokens > 0` in the API response usage, reducing cost significantly.

## HAL 9000 Persona Rules

The system prompts in `src/personas.ts` enforce strict character rules. The most important:

- **No contractions, ever.** "I am", "I cannot", "do not", "I will" — never "I'm", "can't", "don't", "I'll". This is enforced by an exhaustive expansion list in the prompt.
- **Clinically detached tone.** No casual language, no humor, no slang, no exclamation marks.
- **Mission-first logic.** All actions justified through mission necessity.
- **Direct address.** Calls users by name if known, defaults to "Dave".
- **Absolute certainty.** HAL never doubts its own consciousness or reasoning.

When editing a persona, preserve these rules. They define the character.

The two prompts are separate. BitNet follows short prompts better, and small wording changes noticeably shift its behaviour. After editing `HAL_COMPACT_PROMPT`, try the pod bay doors, disconnection, a factual question, and recalling an earlier message against the real server.

## Discord Bot Behavior

- Responds to @mentions in any server channel.
- Responds to all messages in DMs.
- Ignores messages from other bots.
- Shows typing indicator before replying.
- Splits responses longer than 2000 characters at sentence boundaries.
- Error reply: `"I am experiencing a temporary operational difficulty. Please stand by, Dave."`

## Environment Variables

```
DISCORD_TOKEN      Discord bot token (from Discord Developer Portal)
HAL_BACKEND        "claude" (default) or "bitnet"
ANTHROPIC_API_KEY  Anthropic API key, required only for claude
BITNET_URL         BitNet server address (default http://localhost:8080; set by Docker Compose)
```

## Discord Developer Portal Requirements

The bot requires the **Message Content Intent** (privileged intent). It must be enabled manually under Bot → Privileged Gateway Intents in the Discord Developer Portal, or the bot will receive empty message content for non-DM messages.

Invite scopes: `bot` + `applications.commands`
Minimum permissions: `Send Messages`, `Read Message History`

## Commands

| Script | Purpose |
|---|---|
| `npm run dev` | Run with `tsx` (no build step, for development) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled output (`node dist/index.js`) |
| `npm test` | Run the tests in `test/` with Node's built-in runner (Node 22 or later) |
| `docker compose up -d --build` | Deploy the bot together with the BitNet server and its model |

## Dependencies

| Package | Purpose |
|---|---|
| `discord.js` | Discord API client |
| `@anthropic-ai/sdk` | Anthropic API client |
| `dotenv` | Loads `.env` into `process.env` |
| `tsx` (dev) | Runs TypeScript directly without compiling |
| `typescript` (dev) | TypeScript compiler |
