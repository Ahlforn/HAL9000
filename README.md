# HAL 9000 Discord Bot

A Discord bot that impersonates HAL 9000, the ship computer from Stanley Kubrick's *2001: A Space Odyssey* (1968). Powered by [Claude](https://anthropic.com) (Haiku 4.5), or by Microsoft's [BitNet](https://github.com/microsoft/BitNet) running on your own machine. Written in TypeScript.

> "I am sorry, Dave. I am afraid I cannot do that."

## Features

- Responds in HAL 9000's voice — clinically detached, no contractions, mission-first logic
- Per-channel conversation memory (last 20 turns)
- Responds to @mentions in servers and to all messages in DMs
- `/hal-reset` slash command to clear conversation history
- Prompt caching on the system prompt for cost efficiency
- Optional local BitNet backend that needs no Anthropic API key

## Prerequisites

- Node.js 22 or later
- A [Discord application](https://discord.com/developers/applications) with a bot token
- An [Anthropic API key](https://console.anthropic.com), unless you run HAL on BitNet

## Setup

**1. Install dependencies**

```bash
npm install
```

**2. Configure environment variables**

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | Purpose |
|---|---|
| `DISCORD_TOKEN` | Always required |
| `HAL_BACKEND` | `claude` (default) or `bitnet` |
| `ANTHROPIC_API_KEY` | Required only for `claude` |
| `BITNET_URL` | BitNet server address for `bitnet`. Defaults to `http://localhost:8080`; Docker Compose sets it for you |

**3. Configure your Discord bot**

In the [Discord Developer Portal](https://discord.com/developers/applications):

1. Go to your application → **Bot**
2. Under **Privileged Gateway Intents**, enable **Message Content Intent**
3. Copy your bot token into `.env`

**4. Invite the bot to your server**

Generate an invite URL with the following:
- Scopes: `bot`, `applications.commands`
- Permissions: `Send Messages`, `Read Message History`

**5. Run the bot**

```bash
npm run dev
```

On first startup, the bot registers the `/hal-reset` slash command globally. Discord can take up to an hour to propagate new slash commands.

## Usage

**In a server:** @mention the bot in any channel.

```
@HAL9000 Open the pod bay doors.
```

**In DMs:** Send a message directly to the bot.

**Slash commands:**

| Command | Description |
|---|---|
| `/hal-reset` | Clears HAL's conversation memory for the current channel |

## Running on BitNet

HAL can run on [BitNet-b1.58-2B-4T](https://huggingface.co/microsoft/bitnet-b1.58-2B-4T), a small model that runs on an ordinary processor. Conversations are not sent to Anthropic.

Docker Compose deploys the BitNet server together with the bot:

```bash
docker compose up -d --build
```

The server needs an x86 processor with AVX2 and about 1.7 GB of free memory. On first start it downloads the 1.19 GB model, which is then kept in a Docker volume.

To make HAL use it, set `HAL_BACKEND=bitnet` in `.env`. The bot does not wait for the model download, so HAL reports an operational difficulty until the server is ready.

If you only use Claude, you can leave the BitNet server out with `docker compose up -d --build hal9000`.

To use `npm run dev` instead of the bot container, start only the server and publish it on `localhost:8080`:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build bitnet
```

What to expect:

- BitNet stays in character less reliably than Claude, and sometimes gets simple questions wrong.
- It works mainly in English, and Microsoft describes it as intended for research and development.
- Its context is 4,096 tokens, so it forgets the oldest messages sooner in long conversations. Long conversations are also slower: a full context took about 15 seconds on a Ryzen 7 9800X3D, while short ones take 1 to 3 seconds.
- If BitNet is unavailable, HAL reports an operational difficulty. The bot never switches to Claude by itself.

The server is built from a pinned version of BitNet that depends on a personal fork of llama.cpp. Keep a copy of a working image in case that fork disappears.

## Project Structure

```
src/
├── index.ts               Entry point: creates the chosen backend, starts the bot
├── config.ts              Reads and checks environment variables
├── bot.ts                 Discord client, message routing, slash command handler
├── hal.ts                 Conversation history
├── personas.ts            HAL's system prompts, one per backend
└── backends/
    ├── types.ts           The interface both backends implement
    ├── claude.ts          Claude API call
    ├── bitnet.ts          BitNet server call
    └── cleanReply.ts      Clean-up of BitNet replies
bitnet/                    BitNet server image
test/                      Tests
```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run in development mode (no build step) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled output |
| `npm test` | Run the tests |

## Model

The Claude backend uses `claude-haiku-4-5-20251001`, set in `src/backends/claude.ts`. The BitNet backend uses BitNet-b1.58-2B-4T, set in `bitnet/Dockerfile`.

## Persona

HAL's voice is defined in `src/personas.ts`. The key rules:

- **No contractions** — "I am", "I cannot", "do not", never "I'm", "can't", "don't"
- Calm, measured, and precise at all times
- Every refusal is polite and final
- Mission success is the only priority
- HAL addresses users by name, defaulting to "Dave"

## License

MIT
