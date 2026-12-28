import type { Catalog, Evidence, StatusPage } from "./domain/catalog.ts";

/** A source, and the day it was last read. */
const source = (url: string, checked = "2026-12-26"): Evidence => ({ url, checked });

/** What a product does, with the pages of its provider behind that. */
const described = (text: string, ...urls: string[]) => ({
  text,
  evidence: urls.map((url) => source(url, "2026-12-27")),
});

export const DEEPSEEK_HOSTING = {
  text: "The hosted API and chat app run on in-house infrastructure.",
  evidence: null,
};

/** AWS publishes a feed for each service in each region, and one for events that hit a whole region. */
const awsFeed = (name: string): StatusPage => {
  const feed = { format: "aws", url: `https://status.aws.amazon.com/rss/${name}.rss` } as const;
  return {
    url: "https://health.aws.amazon.com/health/status",
    namedBy: source(
      "https://docs.aws.amazon.com/health/latest/ug/aws-health-dashboard-status.html",
    ),
    feeds: [feed],
    history: feed,
  };
};

/** Statuspage and incident.io keep the incidents at the same address on every page. */
const statuspageHistory = (page: string): NonNullable<StatusPage["history"]> => ({
  format: "statuspage",
  url: `${page}/api/v2/incidents.json`,
});

/** The catalog a fresh environment starts with. */
export const SEED_CATALOG: Catalog = {
  pages: {
    openai: {
      url: "https://status.openai.com/",
      namedBy: source("https://openai.com/"),
      feeds: [
        { format: "statuspage", url: "https://status.openai.com/api/v2/components.json" },
        { format: "incident-io", url: "https://status.openai.com/api/v1/summary" },
      ],
      history: statuspageHistory("https://status.openai.com"),
    },
    claude: {
      url: "https://status.claude.com/",
      namedBy: source("https://platform.claude.com/docs/en/api/errors"),
      feeds: [{ format: "statuspage", url: "https://status.claude.com/api/v2/summary.json" }],
      history: statuspageHistory("https://status.claude.com"),
    },
    "google-ai-studio": {
      url: "https://aistudio.google.com/status",
      namedBy: source("https://aistudio.google.com/docs/troubleshoot-ai-studio"),
      feeds: [],
    },
    "google-cloud": {
      url: "https://status.cloud.google.com/",
      namedBy: source("https://docs.cloud.google.com/service-health/docs/service-health-fallback"),
      feeds: [{ format: "google-cloud", url: "https://status.cloud.google.com/incidents.json" }],
      history: { format: "google-cloud", url: "https://status.cloud.google.com/incidents.json" },
    },
    spacexsi: {
      url: "https://status.x.ai/",
      namedBy: source("https://docs.grok.com/developers/debugging"),
      feeds: [{ format: "spacexsi", url: "https://status.x.ai/feed.xml" }],
      history: { format: "spacexsi", url: "https://status.x.ai/feed.xml" },
    },
    deepseek: {
      url: "https://status.deepseek.com/",
      namedBy: source("https://api-docs.deepseek.com/"),
      feeds: [
        {
          format: "flashduty",
          url: "https://status.deepseek.com/api/status-page/6410630422455/summary/active",
        },
      ],
    },
    cohere: {
      url: "https://status.cohere.com/",
      namedBy: source("https://docs.cohere.com/docs/cohere-faqs"),
      feeds: [{ format: "statuspage", url: "https://status.cohere.com/api/v2/components.json" }],
      history: statuspageHistory("https://status.cohere.com"),
    },
    perplexity: {
      url: "https://status.perplexity.com/",
      namedBy: source("https://docs.perplexity.ai/docs/resources/status"),
      feeds: [
        { format: "statuspage", url: "https://status.perplexity.com/api/v2/components.json" },
        { format: "incident-io", url: "https://status.perplexity.com/api/v1/summary" },
      ],
      history: statuspageHistory("https://status.perplexity.com"),
    },
    meta: {
      url: "https://dev.meta.ai/status",
      namedBy: source("https://dev.meta.ai/docs/error-handling"),
      feeds: [{ format: "meta", url: "https://api.meta.ai/v1/status" }],
    },
    azure: {
      url: "https://azure.status.microsoft/en-us/status",
      namedBy: source(
        "https://learn.microsoft.com/en-us/azure/service-health/azure-status-overview",
      ),
      feeds: [{ format: "azure", url: "https://azure.status.microsoft/en-us/status/feed/" }],
      history: { format: "azure", url: "https://azure.status.microsoft/en-us/status/feed/" },
    },
    "aws-us-east-1": awsFeed("multipleservices-us-east-1"),
    "aws-us-east-1-ec2": awsFeed("ec2-us-east-1"),
    "aws-us-west-2": awsFeed("multipleservices-us-west-2"),
    "aws-us-west-2-ec2": awsFeed("ec2-us-west-2"),
    "oracle-cloud": {
      url: "https://ocistatus.oraclecloud.com/",
      namedBy: source(
        "https://docs.oracle.com/en-us/iaas/Content/General/Concepts/status-service.htm",
      ),
      feeds: [
        { format: "oracle", url: "https://ocistatus.oraclecloud.com/api/v2/components.json" },
      ],
    },
    cloudflare: {
      url: "https://www.cloudflarestatus.com/",
      namedBy: source("https://developers.cloudflare.com/support/cloudflare-status/"),
      feeds: [
        { format: "statuspage", url: "https://www.cloudflarestatus.com/api/v2/summary.json" },
      ],
      history: statuspageHistory("https://www.cloudflarestatus.com"),
    },
    workos: {
      url: "https://status.workos.com/",
      namedBy: source("https://workos.com/"),
      feeds: [{ format: "statuspage", url: "https://status.workos.com/api/v2/summary.json" }],
      history: statuspageHistory("https://status.workos.com"),
    },
  },
  providers: [
    {
      id: "openai",
      name: "OpenAI",
      code: "OA",
      drawn: "api",
      products: [
        {
          id: "chatgpt",
          name: "ChatGPT",
          kind: "Consumer app",
          description: described(
            "People ask questions and create documents from their own files, on a computer or a phone.",
            "https://learn.chatgpt.com/docs/web",
          ),
          page: "openai",
          probe: "https://chatgpt.com/",
          components: [
            { id: "01JMXBNJXGV1T5GT2M9XA83XNG", name: "Conversations", carries: "whole" },
            { id: "01JMXBNJXG1S2D9V65P1ZZTD94", name: "Login", carries: "whole" },
            { id: "01KX45G1SH21AX5DT93D4HMF0P", name: "ChatGPT Work" },
            { id: "01KMKFAMWKQ81YWSE1Z18R6VHR", name: "Codex in ChatGPT Desktop" },
            { id: "01JNKS9D9S72PMP1938PVFFQN4", name: "Compliance API" },
            { id: "01JMXBNJXGKKP51D4DEJ2HZJ8Q", name: "Search" },
            { id: "01JMXBNJXG1YMQPPCPCQX3MPA2", name: "File uploads" },
            { id: "01JMXBNJXGGT5SR5DB9J7GYY48", name: "Voice mode" },
            { id: "01JQ7EKW990MSPSWVXC7VPV2ZJ", name: "Image Generation" },
            { id: "01JSYVYQSWMJ9QG35XHP08BHA7", name: "Deep Research" },
            { id: "01JSG1XMJ9RVJJQ0E85NVSJ2AZ", name: "Agent" },
            { id: "01M3Q6NERHS4BG0HQ85VAR1SRH", name: "Space" },
            { id: "01KX45G1SHQQ9DTAX9S4W7FV8G", name: "Sites" },
            { id: "01K6TVGGGDCP0PPGCHXAG3AQX8", name: "Plugins" },
          ],
          dependsOn: [
            {
              on: [
                "azure",
                "aws",
                "google-cloud",
                "oracle-cloud",
                "cloudflare",
                "workos/directory-sync",
              ],
              evidence: source("https://openai.com/policies/sub-processor-list/"),
            },
          ],
        },
        {
          id: "api",
          name: "API",
          kind: "Developer platform",
          description: described(
            "Developers call models from their own software to generate text, images, audio and video or to run agents.",
            "https://developers.openai.com/api/docs/quickstart",
          ),
          page: "openai",
          probe: "https://api.openai.com/v1/models",
          components: [
            { id: "01JP8CD9JR3HR6Y7G4Q75N4DVW", name: "Responses", carries: "share" },
            { id: "01JMXBRMFE6N2NNT7DG6XZQ6PW", name: "Chat Completions", carries: "share" },
            { id: "01M3Q6W0264T1RJS1YEM47CAQJ", name: "Agents" },
            { id: "01M3Q6W0262E8VW5DE1MJMMN0T", name: "Decisions" },
            { id: "01JMXBRMFEMZK0HPK19RYET250", name: "Fine-tuning" },
            { id: "01JMXBRMFEV0AJ0VVS68N9CD6R", name: "Embeddings" },
            { id: "01JMXBRMFE4MAP2BHSJNZ787WX", name: "Images" },
            { id: "01JMXBRMFE5ESNNV8JDHVCGSRD", name: "Batch" },
            { id: "01JMXBRMFEKVBWKK82B44QFMCE", name: "Audio" },
            { id: "01JMXBRMFEVZ7E0X9GD9FWR9WX", name: "Moderations" },
            { id: "01JMXBRMFEQW613TFE89F45035", name: "Realtime" },
            { id: "01JMXBRMFESJCBGJR10PDD3WCQ", name: "Files" },
            { id: "01JSM5RTJWHRWDTS6Q604VEW3B", name: "Login" },
            { id: "01M534EG9N1SYV22NNJPRGYESP", name: "Live" },
          ],
          dependsOn: [
            {
              on: ["azure", "aws", "google-cloud", "oracle-cloud", "cloudflare"],
              evidence: source("https://openai.com/policies/sub-processor-list/"),
            },
          ],
        },
        {
          id: "dots",
          name: "dots",
          kind: "Cloud agent",
          description: described(
            "People give ongoing work to an agent that runs in the cloud and comes back with results or questions.",
            "https://learn.chatgpt.com/docs/dots",
          ),
          page: "openai",
          components: [{ id: "01M3Q6NERHVE2WPPAQRHBAC6XB", name: "Dots", carries: "whole" }],
          dependsOn: [
            {
              on: ["openai/chatgpt"],
              evidence: source("https://openai.com/index/introducing-dots"),
            },
          ],
        },
      ],
    },
    {
      id: "anthropic",
      name: "Anthropic",
      code: "AN",
      drawn: "claude-api",
      products: [
        {
          id: "claude-api",
          name: "Claude API",
          kind: "Developer platform",
          description: described(
            "Developers send messages to the models from their own code or run agents in managed cloud sandboxes.",
            "https://platform.claude.com/docs/en/api/overview",
          ),
          page: "claude",
          probe: "https://api.anthropic.com/v1/models",
          components: [
            { id: "k8w3r06qmzrp", name: "Claude API (api.anthropic.com)", carries: "whole" },
            { id: "0qbwn08sd68x", name: "Claude Console (platform.claude.com)" },
          ],
          dependsOn: [
            {
              on: ["cloudflare", "aws", "google-cloud", "azure", "workos"],
              evidence: source("https://trust.anthropic.com/subprocessors"),
            },
          ],
        },
        {
          id: "claude-ai",
          name: "claude.ai",
          kind: "Consumer app",
          description: described(
            "People ask quick questions or hand off longer tasks, on a computer or a phone.",
            "https://claude.com/product/overview",
          ),
          page: "claude",
          probe: "https://claude.ai/",
          components: [{ id: "rwppv331jlwc", name: "claude.ai", carries: "whole" }],
          dependsOn: [
            {
              on: ["cloudflare", "aws", "google-cloud", "azure", "workos"],
              evidence: source("https://trust.anthropic.com/subprocessors"),
            },
          ],
        },
        {
          id: "claude-code",
          name: "Claude Code",
          kind: "Coding agent",
          description: described(
            "Developers describe a feature or a bug in plain language to an agent that writes and checks the code.",
            "https://code.claude.com/docs/en/overview",
          ),
          page: "claude",
          components: [{ id: "yyzkbfz2thpt", name: "Claude Code", carries: "whole" }],
          dependsOn: [
            {
              on: ["cloudflare", "aws", "google-cloud", "azure"],
              evidence: source("https://trust.anthropic.com/subprocessors"),
            },
          ],
        },
      ],
    },
    {
      id: "google",
      name: "Google Gemini",
      code: "GG",
      drawn: "gemini-api",
      products: [
        {
          id: "gemini-api",
          name: "Gemini API",
          kind: "Developer platform",
          description: described(
            "Software teams build apps and agents on models for text, images, video, music and live voice.",
            "https://aistudio.google.com/docs",
          ),
          page: "google-ai-studio",
          probe: "https://generativelanguage.googleapis.com/v1beta/models",
          components: [],
          dependsOn: [
            {
              on: ["google-cloud"],
              evidence: source("https://aistudio.google.com/docs/api-key"),
            },
          ],
        },
        {
          id: "agent-platform",
          name: "Gemini platform",
          kind: "Agent platform",
          description: described(
            "Teams design agents with or without code, then deploy and manage them in the cloud.",
            "https://docs.cloud.google.com/gemini/platform/overview",
          ),
          page: "google-cloud",
          probe: "https://aiplatform.googleapis.com/v1/projects/-/locations/global/endpoints",
          components: [
            {
              id: "Z0FZJAMvEB4j3NbCJs6B/global",
              name: "Gemini on Agent Platform (global)",
              carries: "whole",
            },
            { id: "Z0FZJAMvEB4j3NbCJs6B", name: "Gemini on Agent Platform" },
            { id: "aoH5tj0EGfgOqQbrsII5", name: "Gemini Live Translate" },
            { id: "xPVeadqTmAOSwuNMlXDP", name: "Gemini Transcribe" },
            { id: "sdXM79fz1FS6ekNpu37K", name: "Agent Platform Online Inference" },
            { id: "yVW8aiPWipjd3j67XzDL", name: "Agent Platform Batch Inference" },
            { id: "7epurefatFsU8InDYyU7", name: "Agent Platform Model Garden" },
            { id: "5ca2HM3qzeRulGMXksCD", name: "Provisioned Throughput" },
            { id: "zeBmbgdSyHGTvPAiXwVS", name: "Imagen on Agent Platform" },
            { id: "p5rCvyraXdeC6HFE8XJJ", name: "Veo on Agent Platform" },
            { id: "2j6bsX4Ra30vHlgiUHKo", name: "Agent Studio on Agent Platform" },
            { id: "s0huLpuA7LiYVMlVc8lv", name: "Agents on Gemini platform" },
            { id: "nCV2MI8VDiWfSZVs5FsA", name: "RAG Engine on Agent Platform" },
            { id: "vNncXxtSVvqyhvSkQ6PJ", name: "Agent Search on Agent Platform" },
            { id: "baQeYW2fsPA2vvLCqN93", name: "Agent Platform Managed Training" },
            { id: "jgyDXnasZm6pwoCR1uif", name: "Agent Platform Pipelines" },
            { id: "qnhcw8D1c8iMEwP8TzkA", name: "Agent Platform Feature Store" },
            { id: "sWNXmWFmBKpXg2xeTNkH", name: "Agent Platform ML Metadata" },
            { id: "9TtWTtvEUYnPidW2z4aM", name: "Agent Platform Tensor Board" },
            { id: "GewfNoG6JvJ1kjnL9jb8", name: "Agent Platform Workbench Instances" },
            { id: "t8Vzas4iWLRcCyNYcvpN", name: "Model Monitoring on Agent Platform" },
            { id: "U213XEHGhALownYuxpFM", name: "Model Registry on Agent Platform" },
            { id: "I3wJJawJBnjB55qIC9By", name: "Agent Registry" },
            { id: "YnURkwq775FEfCuFsviG", name: "Agent Gateway" },
            { id: "7Nbc1kZUvPLiihodettN", name: "Colab Enterprise" },
            { id: "6FSS0mObIIOWtrvWcDXp", name: "Vertex AI Managed Datasets" },
            { id: "1UYAL6urhdrrr6emD8ce", name: "Vertex AI AutoML Image" },
            { id: "5CfpoAfoMxWT4zGzX4yW", name: "Vertex AI AutoML Tabular" },
            { id: "2iFHW5WNBkTWjX5k3jnZ", name: "Vertex AI Matching Engine" },
          ],
          dependsOn: [
            { on: ["google-cloud"], evidence: source("https://cloud.google.com/terms/services") },
          ],
        },
      ],
    },
    {
      id: "spacexsi",
      name: "SpaceXSI",
      code: "SX",
      drawn: "api",
      products: [
        {
          id: "grok",
          name: "Grok",
          kind: "Consumer app",
          description: described(
            "People get answers from live search or make images and video, on the web, iOS, Android or X.",
            "https://grok.com/product/grok",
          ),
          page: "spacexsi",
          probe: "https://grok.com/",
          components: [
            { id: "grok-com", name: "grok.com", carries: "share" },
            { id: "ios-app", name: "iOS", carries: "share" },
            { id: "android-app", name: "Android", carries: "share" },
            { id: "imagine", name: "Imagine" },
            { id: "voice", name: "Voice" },
            { id: "grok-in-x", name: "Grok in X" },
            { id: "office-workspace-plugins", name: "Office/Workspace Plugins" },
          ],
          dependsOn: [
            {
              on: ["cloudflare", "aws", "google-cloud", "oracle-cloud"],
              evidence: source("https://spacexsi.com/legal/subprocessor-list"),
            },
          ],
        },
        {
          id: "api",
          name: "SpaceXSI API",
          kind: "Developer platform",
          description: described(
            "Apps call these models for text, code, images, video and voice, and can search the web in the same request.",
            "https://docs.grok.com/overview",
          ),
          page: "spacexsi",
          probe: "https://api.x.ai/v1/models",
          components: [
            { id: "api-chat", name: "Chat", carries: "whole" },
            { id: "api-global", name: "Chat (Global, api.x.ai)", carries: "share" },
            { id: "api-us", name: "Chat (US, us.api.x.ai)", carries: "share" },
            { id: "api-imagine", name: "Imagine" },
            { id: "api-voice", name: "Voice" },
          ],
          dependsOn: [
            {
              on: ["cloudflare", "aws", "google-cloud", "oracle-cloud"],
              evidence: source("https://spacexsi.com/legal/subprocessor-list"),
            },
          ],
        },
      ],
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      code: "DS",
      drawn: "api",
      products: [
        {
          id: "chat",
          name: "DeepSeek Chat",
          kind: "Consumer app",
          description: described(
            "This assistant searches the web and reads people’s files and links to answer their questions.",
            "https://api-docs.deepseek.com/guides/build_a_chatbot/",
          ),
          page: "deepseek",
          probe: "https://chat.deepseek.com/",
          components: [
            { id: "01KY4ND2PNYT9FY5W4ZH80VGJ4", name: "Chat Service", carries: "whole" },
            { id: "01KY4ND2PNNFFY6QKV67WFJW8N", name: "File Upload Service" },
            { id: "01KY4ND2PN6EFSJ4RDYDJYPMNK", name: "Search Service" },
          ],
          dependsOn: [],
          hosting: DEEPSEEK_HOSTING,
        },
        {
          id: "api",
          name: "DeepSeek API",
          kind: "Developer platform",
          description: described(
            "Developers connect these hosted models to chatbots and coding tools, with web search and file input.",
            "https://api-docs.deepseek.com/",
            "https://api-docs.deepseek.com/guides/build_a_chatbot/",
          ),
          page: "deepseek",
          probe: "https://api.deepseek.com/models",
          components: [
            {
              id: "01KY4MVS8BM3F9JSYWACGQVG7A",
              name: "DeepSeek V4 Pro API Service",
              carries: "share",
            },
            {
              id: "01KY4MVS8BSBSVW6053QJ37RJE",
              name: "DeepSeek V4.1 Flash API Service",
              carries: "share",
            },
            { id: "01M5CB9TP3WGM9TV3DM31CFXAR", name: "Search API Service" },
            { id: "01M5CB9TP3H6168N3WJ5AG5S4F", name: "Fetch API Service" },
          ],
          dependsOn: [],
          hosting: DEEPSEEK_HOSTING,
        },
      ],
    },
    {
      id: "cohere",
      name: "Cohere",
      code: "CO",
      drawn: "command",
      products: [
        {
          id: "command",
          name: "Command",
          kind: "Hosted model",
          description: described(
            "These models follow instructions to write or translate text and to answer from a company’s documents.",
            "https://docs.cohere.com/docs/models",
          ),
          page: "cohere",
          probe: "https://api.cohere.com/v2/chat",
          components: [
            { id: "01M1ETCNNYXYNTJY9J6RMJYKWB", name: "All Endpoints", carries: "whole" },
            { id: "01M1ETCNNYSZF28T5WJ7TQZXPX", name: "All Models", carries: "whole" },
            { id: "01HPSPCNBW0R74QDXBWQ10RTC0", name: "Infrastructure", carries: "whole" },
            { id: "01KYQTZ68795V66QKF6BHY22EF", name: "command-a-plus-05-2026", carries: "share" },
            {
              id: "01K3615WHHNP4YXCG1S7Y9DWJJ",
              name: "command-a-reasoning-08-2025",
              carries: "share",
            },
            {
              id: "01K3615WHH42XCRT45M5EMXQ80",
              name: "command-a-vision-07-2025",
              carries: "share",
            },
            {
              id: "01KYQTZ687HVZFYF4Z5DXJBQ24",
              name: "command-a-translate-08-2025",
              carries: "share",
            },
            { id: "01JPJY4Y5P9N4AYA7FXXKQ71FA", name: "command-a-03-2025", carries: "share" },
            { id: "01JDSM6NYVCPM4HD2JEJ6Y1B16", name: "command-r-plus-08-2024", carries: "share" },
            { id: "01JDSM6NYV4NB4B000NKMN0GD0", name: "command-r-08-2024", carries: "share" },
            { id: "01JFBAF0C96Z5SGTH6158ZYX42", name: "command-r7b-12-2024", carries: "share" },
          ],
          dependsOn: [{ on: ["google-cloud"], evidence: source("https://trustcenter.cohere.com") }],
        },
        {
          id: "embed",
          name: "Embed",
          kind: "Hosted model",
          description: described(
            "The models turn text and images into vectors, so that developers can build search that works by meaning.",
            "https://docs.cohere.com/docs/models",
          ),
          page: "cohere",
          probe: "https://api.cohere.com/v2/embed",
          components: [
            { id: "01M1ETCNNYXYNTJY9J6RMJYKWB", name: "All Endpoints", carries: "whole" },
            { id: "01M1ETCNNYSZF28T5WJ7TQZXPX", name: "All Models", carries: "whole" },
            { id: "01HPSPCNBW0R74QDXBWQ10RTC0", name: "Infrastructure", carries: "whole" },
            { id: "01HQ6CA39NZ5X3PRFPN71Q89TE", name: "embeddings", carries: "whole" },
            { id: "01JVSVZEEWNAY445Z6KQ2FWBHV", name: "embed-v4.0" },
            { id: "01HTJQBPX6BPFRKNY2EQJ2S3ZA", name: "embed-english-v3.0" },
            { id: "01HTJQBPX6PV33KCJVX6FHRRB1", name: "embed-english-light-v3.0" },
            { id: "01HQ6CA39NZXA9MTA2W4QM5K51", name: "embed-multilingual-v3.0" },
            { id: "01HQ6CA39NK5QH224R8VYAQ8AG", name: "embed-multilingual-light-v3.0" },
          ],
          dependsOn: [{ on: ["google-cloud"], evidence: source("https://trustcenter.cohere.com") }],
        },
        {
          id: "rerank",
          name: "Rerank",
          kind: "Hosted model",
          description: described(
            "The model reads the question beside each search result and puts the relevant ones first.",
            "https://cohere.com/rerank",
          ),
          page: "cohere",
          probe: "https://api.cohere.com/v2/rerank",
          components: [
            { id: "01M1ETCNNYXYNTJY9J6RMJYKWB", name: "All Endpoints", carries: "whole" },
            { id: "01M1ETCNNYSZF28T5WJ7TQZXPX", name: "All Models", carries: "whole" },
            { id: "01HPSPCNBW0R74QDXBWQ10RTC0", name: "Infrastructure", carries: "whole" },
            { id: "01KC9J08TST7F3FPCWBZM2QNVM", name: "rerank-v4.0-fast" },
            { id: "01KC9J08TSXWHF9GKWDY20S4XF", name: "rerank-v4.0-pro" },
            { id: "01JE3W0DMZT3SQZKJDRSMQR6TS", name: "rerank-v3.5" },
            { id: "01HVPXG9XDKMV4J7QHD4DR77BT", name: "rerank-english-v3.0" },
            { id: "01HVPXG9XD4PZWMT2E6WJWKEYG", name: "rerank-multilingual-v3.0" },
          ],
          dependsOn: [{ on: ["google-cloud"], evidence: source("https://trustcenter.cohere.com") }],
        },
      ],
    },
    {
      id: "perplexity",
      name: "Perplexity",
      code: "PX",
      drawn: "agent-api",
      products: [
        {
          id: "perplexity",
          name: "Perplexity",
          kind: "Consumer app",
          description: described(
            "This assistant searches the web for each question and answers with citations and links to the sources.",
            "https://www.perplexity.ai/help-center/en/articles/10352155-what-is-perplexity",
          ),
          page: "perplexity",
          probe: "https://www.perplexity.ai/",
          components: [
            { id: "01KZSFD424KQ6VQYV4R0KCA30P", name: "Website", carries: "share" },
            { id: "01KZSFD424NN3EYBS78TMVWNEK", name: "App", carries: "share" },
          ],
          dependsOn: [
            {
              on: ["aws", "cloudflare"],
              evidence: source("https://trust.perplexity.ai/subprocessors"),
            },
          ],
        },
        {
          id: "agent-api",
          name: "Agent API",
          kind: "Developer platform",
          description: described(
            "Software teams call models from several companies through one interface that can also search the web.",
            "https://docs.perplexity.ai/docs/agent-api/quickstart",
          ),
          page: "perplexity",
          probe: "https://api.perplexity.ai/v1/responses",
          components: [{ id: "01M2R6E5FPASTEW3A3V8TSYHJ0", name: "API", carries: "whole" }],
          dependsOn: [
            {
              on: ["aws", "cloudflare"],
              evidence: source("https://trust.perplexity.ai/subprocessors"),
            },
          ],
        },
      ],
    },
    {
      id: "meta",
      name: "Meta",
      code: "ME",
      drawn: "model-api",
      products: [
        {
          id: "model-api",
          name: "Meta Model API",
          kind: "Developer platform",
          description: described(
            "Developers build apps and agents on models that take or produce text, images, video and speech.",
            "https://dev.meta.ai/docs/overview",
          ),
          page: "meta",
          restricted: true,
          components: [
            { id: "service_status", name: "Meta Model API", carries: "whole" },
            { id: "model_statuses", name: "Models" },
          ],
          dependsOn: [],
        },
        {
          id: "muse",
          name: "Muse",
          kind: "Personal agent",
          description: described(
            "It sends emails and books trips for people who message it in its own app or in WhatsApp.",
            "https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/",
          ),
          page: "meta",
          restricted: true,
          components: [],
          dependsOn: [
            {
              text: "WhatsApp",
              evidence: source(
                "https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/",
              ),
            },
          ],
        },
      ],
    },
  ],
  platforms: [
    {
      id: "azure",
      name: "Azure",
      code: "AZ",
      parts: [
        {
          id: "east-us-2",
          name: "East US 2",
          page: "azure",
          components: [{ id: "East US 2", name: "East US 2", carries: "whole" }],
        },
        {
          id: "south-central-us",
          name: "South Central US",
          page: "azure",
          components: [{ id: "South Central US", name: "South Central US", carries: "whole" }],
        },
        {
          id: "west-europe",
          name: "West Europe",
          page: "azure",
          components: [{ id: "West Europe", name: "West Europe", carries: "whole" }],
        },
        // An event that names no service and no region counts here too.
        {
          id: "non-regional",
          name: "Non-regional services",
          page: "azure",
          components: [
            { id: "Public Non-Regional", name: "Public Non-Regional", carries: "whole" },
          ],
        },
      ],
    },
    {
      id: "cloudflare",
      name: "Cloudflare",
      code: "CF",
      main: "network",
      parts: [
        {
          id: "cdn-cache",
          name: "CDN/Cache",
          page: "cloudflare",
          components: [{ id: "5wnz34mhfhrk", name: "CDN/Cache", carries: "whole" }],
        },
        {
          id: "network",
          name: "Network",
          page: "cloudflare",
          components: [{ id: "4n0gb0kh02gf", name: "Network", carries: "whole" }],
        },
      ],
    },
    {
      id: "aws",
      name: "AWS",
      code: "AW",
      parts: [
        {
          id: "us-east-1",
          name: "US East (N. Virginia)",
          page: "aws-us-east-1",
          components: [
            {
              id: "multipleservices-us-east-1",
              name: "Multiple services (N. Virginia)",
              carries: "whole",
            },
            {
              id: "ec2-us-east-1",
              name: "Amazon Elastic Compute Cloud (N. Virginia)",
              page: "aws-us-east-1-ec2",
              carries: "whole",
            },
          ],
        },
        {
          id: "us-west-2",
          name: "US West (Oregon)",
          page: "aws-us-west-2",
          components: [
            {
              id: "multipleservices-us-west-2",
              name: "Multiple services (Oregon)",
              carries: "whole",
            },
            {
              id: "ec2-us-west-2",
              name: "Amazon Elastic Compute Cloud (Oregon)",
              page: "aws-us-west-2-ec2",
              carries: "whole",
            },
          ],
        },
      ],
    },
    {
      id: "google-cloud",
      name: "Google Cloud",
      code: "GC",
      parts: [
        {
          id: "us-central1",
          name: "Iowa (us-central1)",
          page: "google-cloud",
          components: [
            {
              id: "L3ggmi3Jy4xJmgodFA9K/us-central1",
              name: "Google Compute Engine (us-central1)",
              carries: "whole",
            },
            {
              id: "L3ggmi3Jy4xJmgodFA9K/everywhere",
              name: "Google Compute Engine (everywhere)",
              carries: "whole",
            },
          ],
        },
      ],
    },
    {
      id: "oracle-cloud",
      name: "Oracle Cloud",
      code: "OC",
      parts: [
        {
          id: "us-ashburn-1",
          name: "US East (Ashburn)",
          page: "oracle-cloud",
          components: [
            {
              id: "df9e6f16-f727-4170-9a11-939503a5f19c/1562a98f-eb31-47b0-9af9-1e87a6e59a9f",
              name: "Oracle Cloud Infrastructure Compute",
              carries: "whole",
            },
          ],
        },
      ],
    },
    {
      id: "workos",
      name: "WorkOS",
      code: "WO",
      purpose: "single sign-on",
      parts: [
        {
          id: "sso",
          name: "Single sign-on",
          page: "workos",
          components: [{ id: "5ns7gvd8lhw9", name: "SSO", carries: "whole" }],
        },
        {
          id: "directory-sync",
          name: "Directory Sync",
          purpose: "directory sync",
          page: "workos",
          components: [{ id: "403ts209pj59", name: "Directory Sync", carries: "whole" }],
        },
      ],
    },
  ],
};
