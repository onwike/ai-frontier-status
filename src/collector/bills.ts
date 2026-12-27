import type { GatherOptions } from "./gather.ts";

type Secret =
  | "OPENAI_ADMIN_KEY"
  | "OPENAI_PROJECT_ID"
  | "ANTHROPIC_ADMIN_KEY"
  | "ANTHROPIC_WORKSPACE_ID"
  | "XAI_MANAGEMENT_KEY"
  | "XAI_TEAM_ID"
  | "CLOUDFLARE_BILLING_TOKEN"
  | "CLOUDFLARE_ACCOUNT_ID";

/** The keys that open the bills, each with the id of what the board's own calls run under. */
export type BillSecrets = Partial<Record<Secret, string>>;

/** Reads every bill that both of its secrets are set for. */
export const readBills: (
  db: D1Database,
  secrets: BillSecrets,
  options: GatherOptions,
) => Promise<void> = () => Promise.resolve();
