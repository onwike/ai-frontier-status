import { expect, test } from "vitest";
import { linksOf } from "../../src/pages/links.ts";
import { runsOn } from "../../src/pages/sentences.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";

const productsOf = (id: string) =>
  SEED_CATALOG.providers.find((provider) => provider.id === id)?.products ?? [];

test("the line on what each provider runs on", () => {
  const lines = SEED_CATALOG.providers.map(({ id, products }) => [
    id,
    runsOn(linksOf(SEED_CATALOG, products).filter(({ kind }) => kind === "platform")),
  ]);
  expect(Object.fromEntries(lines)).toEqual({
    openai:
      "Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare and uses WorkOS for directory sync.",
    anthropic:
      "Runs on Cloudflare, AWS, Google Cloud and Azure and uses WorkOS for single sign-on.",
    google: "Runs on Google Cloud.",
    spacexsi:
      "Runs on Cloudflare, AWS, Google Cloud and Oracle Cloud and uses WorkOS for single sign-on.",
    deepseek: "",
    cohere: "Runs on Google Cloud.",
    perplexity: "Runs on AWS, Cloudflare, Azure and Google Cloud.",
    meta: "",
  });
});

test("a product can depend on another one, or on something outside the catalog", () => {
  const dots = productsOf("openai").filter(({ id }) => id === "dots");
  expect(linksOf(SEED_CATALOG, dots)).toEqual([
    { kind: "product", name: "ChatGPT", reference: "openai/chatgpt", purpose: null },
  ]);
  const muse = productsOf("meta").filter(({ id }) => id === "muse");
  expect(linksOf(SEED_CATALOG, muse)).toEqual([
    { kind: "other", name: "WhatsApp", reference: null, purpose: null },
  ]);
});

test("a part goes by its platform's name and has a purpose of its own", () => {
  const chatgpt = productsOf("openai").filter(({ id }) => id === "chatgpt");
  expect(linksOf(SEED_CATALOG, chatgpt).at(-1)).toEqual({
    kind: "platform",
    name: "WorkOS",
    reference: "workos/directory-sync",
    purpose: "directory sync",
  });
});
