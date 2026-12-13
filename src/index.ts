import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";
import { createClaudeBackend } from "./backends/claude";
import { createBot } from "./bot";

if (!process.env.DISCORD_TOKEN) {
  console.error("Missing DISCORD_TOKEN environment variable.");
  process.exit(1);
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Missing ANTHROPIC_API_KEY environment variable.");
  process.exit(1);
}

const anthropicClient = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

createBot(createClaudeBackend(anthropicClient));
