export type Config =
  | { backend: "claude"; discordToken: string; anthropicApiKey: string }
  | { backend: "bitnet"; discordToken: string; bitnetUrl: string };

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing ${name} environment variable.`);
  return value;
}

/** Reads the configuration, throwing a readable error if it is incomplete. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const discordToken = required(env, "DISCORD_TOKEN");
  const backend = env.HAL_BACKEND?.trim().toLowerCase() || "claude";

  switch (backend) {
    case "claude":
      return { backend, discordToken, anthropicApiKey: required(env, "ANTHROPIC_API_KEY") };
    case "bitnet": {
      const url = env.BITNET_URL?.trim() || "http://localhost:8080";
      return { backend, discordToken, bitnetUrl: url.replace(/\/+$/, "") };
    }
    default:
      throw new Error(`HAL_BACKEND must be "claude" or "bitnet", not "${backend}".`);
  }
}
