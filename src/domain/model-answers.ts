import type { Tokens } from "./prices.ts";
import { each, parseJson, record, type Fields } from "./shape.ts";

/** What a model answered. The tokens are null when the answer holds no plain count of them. */
export interface ModelAnswer {
  text: string;
  tokens: Tokens | null;
  /** What the answer says that it cost, in billionths of a dollar, or null when it doesn't. */
  nanos: number | null;
}

/** Reads an answer of the Responses API, which several providers share. */
export function readResponse(body: string): ModelAnswer {
  const { output, usage } = answerIn(body);
  const { input_tokens: input, total_tokens: total } = fieldsOf(usage);
  return {
    text: textOf(output, "output", "message"),
    tokens: tokensUpTo(total, input),
    nanos: null,
  };
}

/** Reads an answer of Google's Interactions API. */
export function readInteraction(body: string): ModelAnswer {
  const { steps, usage } = answerIn(body);
  const { total_input_tokens: input, total_tokens: total } = fieldsOf(usage);
  return {
    text: textOf(steps, "steps", "model_output"),
    tokens: tokensUpTo(total, input),
    nanos: null,
  };
}

/** Reads an answer of Anthropic's Messages API. */
export function readMessage(body: string): ModelAnswer {
  const { content, usage } = answerIn(body);
  const { input_tokens: input, output_tokens: output } = fieldsOf(usage);
  return { text: textIn(content, "content"), tokens: tokensOf(input, output), nanos: null };
}

/** Reads an answer of Cohere's chat API, which names the tokens that it bills. */
export function readChat(body: string): ModelAnswer {
  const { message, usage } = answerIn(body);
  const { content } = record(message, "message");
  const { input_tokens: input, output_tokens: output } = fieldsOf(fieldsOf(usage)["billed_units"]);
  return { text: textIn(content, "message.content"), tokens: tokensOf(input, output), nanos: null };
}

const answerIn = (body: string): Fields => record(parseJson(body), "The answer");

/** The text of the entries that have the given type, in one piece. */
const textOf = (entries: unknown, place: string, wanted: string): string =>
  each(entries, place, ({ type, content }, at) =>
    type === wanted ? textIn(content, `${at}.content`) : "",
  ).join("");

const textIn = (parts: unknown, place: string): string =>
  each(parts, place, ({ text }) => (typeof text === "string" ? text : "")).join("");

const fieldsOf = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};

/** Counts everything past the input as output, since some providers count the reasoning apart. */
const tokensUpTo = (total: unknown, input: unknown): Tokens | null =>
  tokensOf(input, Number(total) - Number(input));

const tokensOf = (input: unknown, output: unknown): Tokens | null =>
  isCount(input) && isCount(output) ? { in: input, out: output } : null;

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;
