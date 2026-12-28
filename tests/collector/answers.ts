const saved = import.meta.glob<string>("../fixtures/feeds/**/*.{json,xml}", {
  query: "?raw",
  import: "default",
  eager: true,
});
/** A saved answer for each feed, by a part of its address. */
const ANSWERS: readonly (readonly [part: string, path: string])[] = [
  ["/api/v2/incidents.json", "statuspage/cohere-incidents.json"],
  ["status.openai.com/api/v2", "statuspage/openai-components.json"],
  ["status.openai.com/api/v1", "incident-io/openai-all-clear.json"],
  ["status.claude.com", "statuspage/claude-open-incident.json"],
  ["status.cloud.google.com", "google-cloud/open-incident.json"],
  ["status.x.ai", "spacexsi/all-clear.xml"],
  ["status.deepseek.com", "flashduty/deepseek-components.json"],
  ["status.cohere.com", "statuspage/cohere-components.json"],
  ["status.perplexity.com/api/v2", "statuspage/perplexity-components.json"],
  ["status.perplexity.com/api/v1", "incident-io/perplexity-all-clear.json"],
  ["api.meta.ai", "meta/all-clear.json"],
  ["azure.status.microsoft", "azure/all-clear.xml"],
  ["status.aws.amazon.com", "aws/oregon-all-clear.xml"],
  ["ocistatus.oraclecloud.com", "oracle/all-clear.json"],
  ["cloudflarestatus.com", "statuspage/cloudflare-minor-headline.json"],
  ["status.workos.com", "statuspage/workos-all-clear.json"],
];

/** What the feed at an address once answered, or null for any other address. */
export function savedAnswer(url: string): string | null {
  const answer = ANSWERS.find(([part]) => url.includes(part));
  return answer === undefined ? null : (saved[`../fixtures/feeds/${answer[1]}`] ?? null);
}
