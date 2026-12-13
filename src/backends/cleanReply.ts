// The small BitNet model does not reliably follow HAL's "no contractions" rule
// and sometimes wraps its whole reply in quotes or brackets. Fix both here.

const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;

const PRONOUNS = "I|you|he|she|it|we|they";
const IS_WORDS = "it|that|there|here|what|who|he|she";

const QUESTION = new RegExp(`\\b(?!ain't)(\\w+)n't (${PRONOUNS})\\b`, "gi");
const NEGATION = /\b(?!ain't)(\w+)n't\b/gi;
const WOULD = new RegExp(`\\b(${PRONOUNS})'d\\b`, "gi");
const HAS = new RegExp(`\\b(${IS_WORDS})'s(?= (?:been|got)\\b)`, "gi");
const IS = new RegExp(`\\b(${IS_WORDS})'s\\b`, "gi");

/** Applies `change` to everything except code blocks and inline code. */
function outsideCode(text: string, change: (part: string) => string): string {
  return text
    .split(CODE)
    .map((part, index) => (index % 2 === 0 ? change(part) : part))
    .join("");
}

/** The full verb in front of "n't": "ca" → "can", "Wo" → "Will", "do" → "do". */
function fullVerb(stem: string): string {
  switch (stem.toLowerCase()) {
    case "ca":
      return `${stem}n`;
    case "wo":
      return `${stem[0]}ill`;
    case "sha":
      return `${stem}ll`;
    default:
      return stem;
  }
}

function expandContractions(text: string): string {
  return text
    .replace(/\b(let)'s\b/gi, "$1 us")
    .replace(QUESTION, (_match, stem, pronoun) => `${fullVerb(stem)} ${pronoun} not`)
    .replace(/\b(can)'t\b/gi, "$1not")
    .replace(NEGATION, (_match, stem) => `${fullVerb(stem)} not`)
    .replace(/\b(I)'m\b/gi, "$1 am")
    .replace(WOULD, "$1 would")
    .replace(/\b(\w+)'re\b/gi, "$1 are")
    .replace(/\b(\w+)'ve\b/gi, "$1 have")
    .replace(/\b(\w+)'ll\b/gi, "$1 will")
    .replace(HAS, "$1 has")
    .replace(IS, "$1 is");
}

function unwrap(text: string): string {
  const wrapped =
    /^"([^"]*)"$/.exec(text) ??
    /^“([^“”]*)”$/.exec(text) ??
    /^\[([^[\]]*)\]$/.exec(text);
  return wrapped ? wrapped[1].trim() : text;
}

export function cleanReply(text: string): string {
  const straightened = outsideCode(text.trim(), (part) => part.replace(/[‘’]/g, "'"));
  return outsideCode(unwrap(straightened), expandContractions);
}
