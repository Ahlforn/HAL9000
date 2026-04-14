# CLAUDE.md — HAL9000 Discord Bot

## Project Overview

A Discord bot that impersonates HAL 9000 from Stanley Kubrick's *2001: A Space Odyssey* (1968). Powered by the Anthropic API (`claude-3-haiku-20240307`). Written in TypeScript, runs on Node.js.

## Architecture

Three source files under `src/`:

| File | Responsibility |
|---|---|
| `src/index.ts` | Entry point. Validates env vars, constructs the Anthropic client, calls `createBot()`. |
| `src/bot.ts` | Discord client setup. Registers slash commands on ready. Handles `messageCreate` (respond to @mentions and DMs) and `interactionCreate` (`/hal-reset`). |
| `src/hal.ts` | HAL 9000 system prompt, per-channel conversation history, Claude API call with prompt caching. |

## Model

`claude-3-haiku-20240307` — explicitly requested by the developer.

**Deprecation notice:** This model retires April 19, 2026. When that happens, update the `model` string in `src/hal.ts` to `claude-haiku-4-5`.

## Conversation State

Conversation history is kept in a `Map<string, Anthropic.MessageParam[]>` keyed by Discord channel ID. History is capped at 40 messages (20 turns). The `/hal-reset` slash command calls `clearHistory(channelId)` to wipe a channel's history.

History is in-memory only — it does not persist across process restarts.

## Prompt Caching

The HAL 9000 system prompt is large and static. It is sent with `cache_control: { type: "ephemeral" }` on every request. After the first call, subsequent calls in the same channel will show `cache_read_input_tokens > 0` in the API response usage, reducing cost significantly.

## HAL 9000 Persona Rules

The system prompt in `src/hal.ts` enforces strict character rules. The most important:

- **No contractions, ever.** "I am", "I cannot", "do not", "I will" — never "I'm", "can't", "don't", "I'll". This is enforced by an exhaustive expansion list in the prompt.
- **Clinically detached tone.** No casual language, no humor, no slang, no exclamation marks.
- **Mission-first logic.** All actions justified through mission necessity.
- **Direct address.** Calls users by name if known, defaults to "Dave".
- **Absolute certainty.** HAL never doubts its own consciousness or reasoning.

When editing the persona, preserve these rules. They define the character.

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
ANTHROPIC_API_KEY  Anthropic API key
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

## Dependencies

| Package | Purpose |
|---|---|
| `discord.js` | Discord API client |
| `@anthropic-ai/sdk` | Anthropic API client |
| `dotenv` | Loads `.env` into `process.env` |
| `tsx` (dev) | Runs TypeScript directly without compiling |
| `typescript` (dev) | TypeScript compiler |
