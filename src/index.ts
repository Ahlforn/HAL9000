import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";
import { createBitNetBackend } from "./backends/bitnet";
import { createClaudeBackend } from "./backends/claude";
import type { ChatBackend } from "./backends/types";
import { createBot } from "./bot";
import { loadConfig, type Config } from "./config";

function readConfig(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

function createBackend(config: Config): ChatBackend {
  return config.backend === "bitnet"
    ? createBitNetBackend({ url: config.bitnetUrl })
    : createClaudeBackend(new Anthropic({ apiKey: config.anthropicApiKey }));
}

const backend = createBackend(readConfig());
console.log(`HAL 9000 backend: ${backend.name}`);
createBot(backend);
