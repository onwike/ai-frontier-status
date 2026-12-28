/** Addresses that pages had before, and where each page stands now. */
export const MOVED: Readonly<Record<string, string>> = {
  "/openai/realtime-api": "/openai/api",
  "/openai/image-api": "/openai/api",
  "/openai/playground": "/openai",
  "/openai/sora": "/openai",
  "/google/vertex-gemini": "/google/agent-platform",
  "/google/vertex-studio": "/google/agent-platform",
  "/google/ai-studio": "/google",
  "/xai": "/spacexsi",
  "/xai/grok": "/spacexsi/grok",
  "/xai/grok-api": "/spacexsi/api",
  "/xai/grok-in-x": "/spacexsi/grok",
  "/deepseek/deepseek-chat": "/deepseek/chat",
  "/deepseek/deepseek-api": "/deepseek/api",
  "/cohere/chat": "/cohere/command",
  "/perplexity/perplexity-web": "/perplexity/perplexity",
  "/perplexity/sonar-api": "/perplexity/agent-api",
  "/cloudflare": "/platforms/cloudflare",
  "/gcp": "/platforms/google-cloud",
  "/dep/azure-east-us-2": "/platforms/azure",
  "/dep/azure-south-central-us": "/platforms/azure",
  "/dep/azure-west-europe": "/platforms/azure",
  "/dep/azure-openai-service": "/platforms/azure",
  "/dep/aws-us-east-1": "/platforms/aws",
  "/dep/aws-us-west-2": "/platforms/aws",
  "/dep/gcp-us-central1": "/platforms/google-cloud",
  "/dep/oracle-us-ashburn-1": "/platforms/oracle-cloud",
  "/dep/cloudflare-global": "/platforms/cloudflare",
  "/dep/auth0-identity": "/platforms/workos",
};

/** The present path of a page, with single slashes and without one at its end. */
export function currentPath(path: string): string {
  const plain = path.replace(/\/+/g, "/").replace(/(?<=.)\/$/, "");
  return MOVED[plain] ?? plain;
}
