import { expect, test } from "vitest";
import { providersPage } from "../../src/pages/providers.ts";
import { at, READER, sample } from "./sample.ts";

const DATA = sample({ trouble: { "cloudflare/network": ["Degraded", at(13, 10)] } });
const page = providersPage(DATA, READER);
const productsOf = (id: string) => page.providers.find((provider) => provider.id === id)?.products;

test("the list counts what it holds, in numerals once a count has no word", () => {
  expect(page.intro).toBe(
    "8 providers and 19 products, each with its own status and dependencies.",
  );
  const { catalog } = DATA;
  const few = (count: number) => {
    const providers = catalog.providers.slice(0, count);
    return providersPage({ ...DATA, catalog: { ...catalog, providers } }, READER).intro;
  };
  expect(few(2)).toBe("Two providers and six products, each with its own status and dependencies.");
  const [first] = catalog.providers;
  const one = [{ ...first, products: first?.products.slice(0, 1) }] as typeof catalog.providers;
  expect(providersPage({ ...DATA, catalog: { ...catalog, providers: one } }, READER).intro).toBe(
    "One provider and one product, each with its own status and dependencies.",
  );
});

test("each provider comes with its state and the number of its products", () => {
  expect(page.providers.map(({ code, state, count }) => `${code} ${state} ${count}`)).toEqual([
    "OA Operational 3 products",
    "AN Operational 3 products",
    "GG Operational 2 products",
    "SX Operational 2 products",
    "DS Operational 2 products",
    "CO Operational 3 products",
    "PX Operational 2 products",
    "ME Operational 2 products",
  ]);
});

test("each product says what it is, what it depends on and whether that puts it at risk", () => {
  expect(productsOf("openai")).toMatchObject([
    {
      name: "ChatGPT",
      href: "/openai/chatgpt",
      kind: "Consumer app",
      dependsOn: "Depends on Azure, AWS, Google Cloud, Oracle Cloud, Cloudflare and WorkOS",
      state: "Operational",
      atRisk: true,
    },
    { name: "API", atRisk: true },
    { name: "dots", dependsOn: "Depends on ChatGPT", atRisk: false },
  ]);
  expect(productsOf("deepseek")).toMatchObject([
    { dependsOn: "Own infrastructure", atRisk: false },
    { dependsOn: "Own infrastructure" },
  ]);
  expect(productsOf("meta")).toMatchObject([
    { name: "Meta Model API", dependsOn: "" },
    { name: "Muse", dependsOn: "Depends on WhatsApp", state: "Not listed" },
  ]);
  expect(productsOf("google")?.[0]).toMatchObject({ name: "Gemini API", state: "Unknown" });
});
