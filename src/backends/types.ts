export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** A model HAL can speak through. Each backend supplies its own persona. */
export interface ChatBackend {
  /** Used in log messages. */
  readonly name: string;
  /** `messages` is the conversation so far, ending with the newest user message. */
  respond(messages: readonly ChatMessage[]): Promise<string>;
}
