import { FEED_READERS } from "../../src/domain/feeds/readers.ts";
import type { FeedReading } from "../../src/domain/feeds/reading.ts";
import type { Poll } from "../../src/domain/official.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture } from "./feeds/captures.ts";

export const NOW = new Date("2026-12-26T04:15:00Z");

export const FEED = {
  openai: "https://status.openai.com/api/v2/components.json",
  openaiFallback: "https://status.openai.com/api/v1/summary",
  claude: "https://status.claude.com/api/v2/summary.json",
  googleCloud: "https://status.cloud.google.com/incidents.json",
  spacexsi: "https://status.x.ai/feed.xml",
  deepseek: "https://status.deepseek.com/api/status-page/6410630422455/summary/active",
  cohere: "https://status.cohere.com/api/v2/components.json",
  perplexity: "https://status.perplexity.com/api/v2/components.json",
  perplexityFallback: "https://status.perplexity.com/api/v1/summary",
  meta: "https://api.meta.ai/v1/status",
  azure: "https://azure.status.microsoft/en-us/status/feed/",
  awsVirginia: "https://status.aws.amazon.com/rss/multipleservices-us-east-1.rss",
  awsVirginiaEc2: "https://status.aws.amazon.com/rss/ec2-us-east-1.rss",
  awsOregon: "https://status.aws.amazon.com/rss/multipleservices-us-west-2.rss",
  awsOregonEc2: "https://status.aws.amazon.com/rss/ec2-us-west-2.rss",
  oracle: "https://ocistatus.oraclecloud.com/api/v2/components.json",
  cloudflare: "https://www.cloudflarestatus.com/api/v2/summary.json",
  workos: "https://status.workos.com/api/v2/summary.json",
} as const;

/** A quiet answer for each feed: nothing in the catalog is in trouble. */
const QUIET: Readonly<Record<string, string>> = {
  [FEED.openai]: capture("statuspage/openai-components.json"),
  [FEED.openaiFallback]: capture("incident-io/openai-all-clear.json"),
  [FEED.claude]: capture("statuspage/claude-open-incident.json"),
  [FEED.googleCloud]: capture("google-cloud/open-incident.json"),
  [FEED.spacexsi]: capture("spacexsi/all-clear.xml"),
  [FEED.deepseek]: capture("flashduty/deepseek-components.json"),
  [FEED.cohere]: capture("statuspage/cohere-components.json"),
  [FEED.perplexity]: capture("statuspage/perplexity-components.json"),
  [FEED.perplexityFallback]: capture("incident-io/perplexity-all-clear.json"),
  [FEED.meta]: capture("meta/all-clear.json"),
  [FEED.azure]: capture("azure/all-clear.xml"),
  [FEED.awsVirginia]: capture("aws/oregon-all-clear.xml"),
  [FEED.awsVirginiaEc2]: capture("aws/oregon-all-clear.xml"),
  [FEED.awsOregon]: capture("aws/oregon-all-clear.xml"),
  [FEED.awsOregonEc2]: capture("aws/oregon-all-clear.xml"),
  [FEED.oracle]: capture("oracle/all-clear.json"),
  [FEED.cloudflare]: capture("statuspage/cloudflare-minor-headline.json"),
  [FEED.workos]: capture("statuspage/workos-all-clear.json"),
};

const formats = new Map(
  Object.values(SEED_CATALOG.pages).flatMap(({ feeds }) =>
    feeds.map(({ url, format }) => [url, format] as const),
  ),
);

function read(url: string, body: string): FeedReading {
  const format = formats.get(url);
  if (format === undefined) throw new Error(`The catalog has no feed at ${url}.`);
  return FEED_READERS[format](body);
}

const quiet = new Map(Object.entries(QUIET).map(([url, body]) => [url, read(url, body)]));

/** One poll of every feed in the catalog. Each feed is quiet unless the test gives it another answer. */
export function pollsWith(answers: Readonly<Record<string, string>> = {}): Map<string, Poll> {
  const polls = new Map([...quiet].map(([url, reading]) => [url, { readAt: NOW, reading }]));
  for (const [url, body] of Object.entries(answers)) {
    polls.set(url, { readAt: NOW, reading: read(url, body) });
  }
  return polls;
}

/** A Statuspage capture with some of its components in another state, or gone where that is null. */
export function withComponents(
  path: string,
  states: Readonly<Record<string, string | null>>,
): string {
  const feed = JSON.parse(capture(path)) as { components: { id: string; status: string }[] };
  const listed = new Set(feed.components.map(({ id }) => id));
  for (const id of Object.keys(states)) {
    if (!listed.has(id)) throw new Error(`${path} doesn't list ${id}.`);
  }
  const components = feed.components.flatMap((component) => {
    const status = states[component.id];
    return status === null ? [] : [{ ...component, status: status ?? component.status }];
  });
  return JSON.stringify({ ...feed, components });
}
