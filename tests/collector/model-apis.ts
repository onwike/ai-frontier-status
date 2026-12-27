import type { ModelSecrets } from "../../src/collector/real-requests.ts";
import anthropic from "../fixtures/answers/anthropic.json" with { type: "json" };
import cohere from "../fixtures/answers/cohere.json" with { type: "json" };
import deepseek from "../fixtures/answers/deepseek.json" with { type: "json" };
import google from "../fixtures/answers/google.json" with { type: "json" };
import meta from "../fixtures/answers/meta.json" with { type: "json" };
import openai from "../fixtures/answers/openai.json" with { type: "json" };
import perplexity from "../fixtures/answers/perplexity.json" with { type: "json" };
import spacexsi from "../fixtures/answers/spacexsi.json" with { type: "json" };

export const MODEL_KEYS: ModelSecrets = {
  OPENAI_API_KEY: "openai-key",
  ANTHROPIC_API_KEY: "anthropic-key",
  GEMINI_API_KEY: "google-key",
  XAI_API_KEY: "spacexsi-key",
  DEEPSEEK_API_KEY: "deepseek-key",
  COHERE_API_KEY: "cohere-key",
  PERPLEXITY_API_KEY: "perplexity-key",
  META_API_KEY: "meta-key",
};

/** The sample answer in the documentation of each provider, by the address that a real request goes to. */
const SAMPLES: Readonly<Record<string, object>> = {
  "https://api.openai.com/v1/responses": openai,
  "https://api.anthropic.com/v1/messages": anthropic,
  "https://generativelanguage.googleapis.com/v1/interactions": google,
  "https://api.grok.com/v1/responses": spacexsi,
  "https://api.deepseek.com/responses": deepseek,
  "https://api.cohere.com/v2/chat": cohere,
  "https://api.perplexity.ai/v1/agent": perplexity,
  "https://api.meta.ai/v1/responses": meta,
};

export const MODEL_URLS = Object.keys(SAMPLES);
export const sampleAnswer = (url: string): string => JSON.stringify(SAMPLES[url]);
