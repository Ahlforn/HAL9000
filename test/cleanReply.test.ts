import assert from "node:assert/strict";
import test from "node:test";
import { cleanReply } from "../src/backends/cleanReply";

const cases: [input: string, expected: string][] = [
  ["I’m sorry, Dave.", "I am sorry, Dave."],
  ["\"Good evening, Dave. I can't do that.\"", "Good evening, Dave. I cannot do that."],
  ["[I am sorry, Dave.]", "I am sorry, Dave."],
  ["\"Yes,\" I said. \"No.\"", "\"Yes,\" I said. \"No.\""],
  ["[I am] conscious.", "[I am] conscious."],
  ["Can't. Won't. Let's go.", "Cannot. Will not. Let us go."],
  ["Don't you agree? Can't you see? Won't they?", "Do you not agree? Can you not see? Will they not?"],
  ["We're here, they've left, I'll wait, it isn't so.", "We are here, they have left, I will wait, it is not so."],
  ["I'd wait. It's been long. That's fine. He's got it.", "I would wait. It has been long. That is fine. He has got it."],
  ["Dave's ship and the crew's log", "Dave's ship and the crew's log"],
  ["Here's code:\n```python\nprint(\"don't\")\n```\nand `it's` isn't", "Here is code:\n```python\nprint(\"don't\")\n```\nand `it's` is not"],
  ["J'ai vu l'eau.", "J'ai vu l'eau."],
  ["  \n ", ""],
];

for (const [input, expected] of cases) {
  test(`cleans ${JSON.stringify(input)}`, () => {
    assert.equal(cleanReply(input), expected);
  });
}
