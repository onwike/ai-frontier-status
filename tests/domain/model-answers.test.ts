import { describe, expect, test } from "vitest";
import {
  readChat,
  readInteraction,
  readMessage,
  readResponse,
} from "../../src/domain/model-answers.ts";
import { ShapeError } from "../../src/domain/shape.ts";
import anthropic from "../fixtures/answers/anthropic.json" with { type: "json" };
import cohere from "../fixtures/answers/cohere.json" with { type: "json" };
import deepseek from "../fixtures/answers/deepseek.json" with { type: "json" };
import google from "../fixtures/answers/google.json" with { type: "json" };
import meta from "../fixtures/answers/meta.json" with { type: "json" };
import openai from "../fixtures/answers/openai.json" with { type: "json" };
import perplexity from "../fixtures/answers/perplexity.json" with { type: "json" };
import spacexsi from "../fixtures/answers/spacexsi.json" with { type: "json" };

/** A sample answer with some of its fields changed. */
const answer = (sample: object, changes: object = {}) => JSON.stringify({ ...sample, ...changes });

test.each([
  ["OpenAI", readResponse, openai, "The little unicorn", { in: 36, out: 16 }],
  ["Anthropic", readMessage, anthropic, "Hi!", { in: 2_095, out: 503 }],
  ["Google", readInteraction, google, "Hello!", { in: 7, out: 42 }],
  ["SpaceXSI", readResponse, spacexsi, "101", { in: 32, out: 119 }],
  ["DeepSeek", readResponse, deepseek, "Hello!", { in: 7, out: 11 }],
  ["Cohere", readChat, cohere, "LLMs", { in: 5, out: 418 }],
  ["Perplexity", readResponse, perplexity, "Supervised learning", { in: 20, out: 222 }],
  ["Meta", readResponse, meta, "The capital of France", { in: 69, out: 163 }],
])("the sample answer of %s gives its text and its tokens", (_, read, sample, start, tokens) => {
  const reading = read(answer(sample));
  expect(reading.text).toMatch(new RegExp(`^${start}`));
  expect(reading.tokens).toEqual(tokens);
});

describe("The text of an answer", () => {
  test("leaves out what the model thought", () => {
    const thought = { type: "reasoning", content: [{ type: "reasoning_text", text: "Hmm." }] };
    expect(readResponse(answer(openai, { output: [thought] })).text).toBe("");
    const step = { type: "thought", content: [{ type: "text", text: "Hmm." }] };
    expect(readInteraction(answer(google, { steps: [step] })).text).toBe("");
    const block = { type: "thinking", thinking: "Hmm.", signature: "a" };
    expect(readMessage(answer(anthropic, { content: [block] })).text).toBe("");
    expect(readChat(answer(cohere, { message: { content: [block] } })).text).toBe("");
  });

  test("puts its parts in one piece", () => {
    const part = (text: string) => ({ type: "output_text", text });
    const output = ["a", "b"].map((text) => ({
      type: "message",
      content: [part(text), part("-")],
    }));
    expect(readResponse(answer(openai, { output })).text).toBe("a-b-");
  });
});

describe("The tokens of an answer", () => {
  test.each([
    undefined,
    null,
    "many",
    {},
    { input_tokens: 5 },
    { total_tokens: 5 },
    { input_tokens: 5, total_tokens: 4 },
    { input_tokens: -5, total_tokens: 4 },
    { input_tokens: 0.5, total_tokens: 4.5 },
    { input_tokens: "5", total_tokens: 9 },
    { input_tokens: 5, total_tokens: 1e300 },
    { input_tokens: 1e300, total_tokens: 2e300 },
  ])("are unknown without a plain count: %j", (usage) => {
    expect(readResponse(answer(openai, { usage })).tokens).toBeNull();
  });

  test("are the ones that Cohere bills", () => {
    const usage = { tokens: { input_tokens: 71, output_tokens: 418 } };
    expect(readChat(answer(cohere, { usage })).tokens).toBeNull();
  });
});

describe("The cost of an answer", () => {
  test("is what SpaceXSI says in ticks, and Perplexity in dollars", () => {
    const usage = { input_tokens: 199, output_tokens: 1, total_tokens: 200 };
    const ticks = { ...usage, cost_in_usd_ticks: 158_507 };
    expect(readResponse(answer(spacexsi, { usage: ticks })).nanos).toBe(15_851);
    expect(readResponse(answer(perplexity)).nanos).toBe(4_520_000);
  });

  test.each([
    null,
    {},
    { cost_in_usd_ticks: null },
    { cost_in_usd_ticks: "158500" },
    { cost_in_usd_ticks: -10 },
    { cost_in_usd_ticks: 1e300 },
    { cost: { currency: "USD" } },
    { cost: { currency: "USD", total_cost: "0.01" } },
    { cost: { currency: "EUR", total_cost: 0.01 } },
  ])("is unknown when it names no plain amount: %j", (usage) => {
    expect(readResponse(answer(openai, { usage })).nanos).toBeNull();
  });
});

test.each([
  ["<html></html>", readResponse, "The text isn't JSON."],
  ["[]", readResponse, "The answer isn't an object."],
  ["{}", readResponse, "output isn't a list."],
  ['{"output":[{"type":"message"}]}', readResponse, "output[0].content isn't a list."],
  ["{}", readInteraction, "steps isn't a list."],
  ["{}", readMessage, "content isn't a list."],
  ["{}", readChat, "message isn't an object."],
  ['{"message":{}}', readChat, "message.content isn't a list."],
])("an answer in another shape is an error: %s", (body, read, message) => {
  expect(() => read(body)).toThrow(new ShapeError(message));
});
