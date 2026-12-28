import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FOLDER = join(import.meta.dirname, "../../fixtures/feeds");

/** The path of every saved response, which starts with the feed's format. */
export const CAPTURES = readdirSync(FOLDER, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(?:json|xml)$/.test(path) && !path.endsWith(".source.json"))
  .sort();

export const capture = (path: string): string => readFileSync(join(FOLDER, path), "utf8");

/** Where and when a response was captured, from the file beside it. */
export const sourceOf = (path: string) =>
  JSON.parse(capture(path.replace(/\.\w+$/, ".source.json"))) as {
    url: string;
    capturedAt: string;
    sha256: string;
  };

/** A capture with one passage changed, for an answer no saved response shows. */
export function edited(path: string, passage: string, replacement: string): string {
  const body = capture(path);
  if (!body.includes(passage)) throw new Error(`${path} doesn't hold the passage to change.`);
  return body.replace(passage, () => replacement);
}

/** Google's open incident on its own, with some of its fields changed. */
export function googleIncident(changes: object): string {
  const [incident] = JSON.parse(capture("google-cloud/open-incident.json")) as [object];
  return JSON.stringify([{ ...incident, ...changes }]);
}

/** Two of DeepSeek's components, by the ids that its status page gives them. */
export const DEEPSEEK = {
  chat: "01KY4ND2PNYT9FY5W4ZH80VGJ4",
  search: "01KY4ND2PN6EFSJ4RDYDJYPMNK",
};

/** An incident from the history of DeepSeek's status page, as it stood before its end. */
const DEEPSEEK_INCIDENT = {
  change_id: 7387201450716,
  page_id: 6410630422455,
  type: "incident",
  title: "DeepSeek 网页 部分中断（DeepSeek Web Partially Unavailable）",
  status: "identified",
  affected_components: [
    {
      component_id: DEEPSEEK.chat,
      section_id: "01KY4ND2MQAQKEAGJKTNGREKBR",
      name: "对话服务(Chatservice)",
      description: "对话服务可用性(The availability of Chat Service)",
      available_since_seconds: 1706745600,
      order_id: 1,
      status: "partial_outage",
    },
  ],
  start_at_seconds: 1797313198,
  updates: [
    {
      update_id: "01M9W3DY7X7CX925V7N78KJMNR",
      at_seconds: 1797313198,
      status: "identified",
      description:
        "已定位原因，正在实施修复。\n\nThe cause has been identified and a fix is being implemented.",
      component_changes: [
        {
          component_id: DEEPSEEK.chat,
          component_name: "对话服务(Chatservice)",
          status: "partial_outage",
        },
      ],
    },
  ],
  notify_subscribers: true,
};

/** DeepSeek's answer while its incident is open, once for each set of changed fields. */
export function deepseekIncidents(...changes: object[]): string {
  const open = changes.map((fields) => ({ ...DEEPSEEK_INCIDENT, ...fields }));
  return edited(
    "flashduty/deepseek-components.json",
    '"active_changes":[]',
    `"active_changes":${JSON.stringify(open)}`,
  );
}
