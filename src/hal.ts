import type { ChatBackend, ChatMessage } from "./backends/types";

const conversationHistory = new Map<string, ChatMessage[]>();
const MAX_HISTORY_MESSAGES = 40; // 20 turns × 2 messages per turn

export function clearHistory(channelId: string): void {
  conversationHistory.delete(channelId);
}

export async function getHalResponse(
  channelId: string,
  userMessage: string,
  backend: ChatBackend,
  username: string
): Promise<string> {
  const question: ChatMessage = {
    role: "user",
    content: `[User's name: ${username}]\n${userMessage}`,
  };

  const reply = await backend.respond([
    ...(conversationHistory.get(channelId) ?? []),
    question,
  ]);

  // Read the history again: it may have changed or been reset during the request.
  const history = conversationHistory.get(channelId) ?? [];
  conversationHistory.set(
    channelId,
    [...history, question, { role: "assistant" as const, content: reply }].slice(
      -MAX_HISTORY_MESSAGES
    )
  );

  return reply;
}
