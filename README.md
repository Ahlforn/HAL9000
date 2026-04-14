# HAL 9000 Discord Bot

A Discord bot that impersonates HAL 9000, the ship computer from Stanley Kubrick's *2001: A Space Odyssey* (1968). Powered by [Claude](https://anthropic.com) (Haiku 3), written in TypeScript.

> "I am sorry, Dave. I am afraid I cannot do that."

## Features

- Responds in HAL 9000's voice — clinically detached, no contractions, mission-first logic
- Per-channel conversation memory (last 20 turns)
- Responds to @mentions in servers and to all messages in DMs
- `/hal-reset` slash command to clear conversation history
- Prompt caching on the system prompt for cost efficiency

## Prerequisites

- Node.js 18 or later
- A [Discord application](https://discord.com/developers/applications) with a bot token
- An [Anthropic API key](https://console.anthropic.com)

## Setup

**1. Install dependencies**

```bash
npm install
```

**2. Configure environment variables**

```bash
cp .env.example .env
```

Edit `.env` and fill in both values:

```
DISCORD_TOKEN=your_discord_bot_token_here
ANTHROPIC_API_KEY=your_anthropic_api_key_here
```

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

## Project Structure

```
src/
├── index.ts   Entry point — loads env, creates clients, starts bot
├── bot.ts     Discord client, message routing, slash command handler
└── hal.ts     HAL 9000 system prompt, conversation history, Claude API call
```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run in development mode (no build step) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled output |

## Model

Uses `claude-3-haiku-20240307`. This model is deprecated and retires **April 19, 2026** — update the model string in `src/hal.ts` to `claude-haiku-4-5` at that point.

## Persona

HAL's voice is defined in `src/hal.ts`. The key rules:

- **No contractions** — "I am", "I cannot", "do not", never "I'm", "can't", "don't"
- Calm, measured, and precise at all times
- Every refusal is polite and final
- Mission success is the only priority
- HAL addresses users by name, defaulting to "Dave"

## License

MIT
