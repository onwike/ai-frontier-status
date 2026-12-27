/** What a provider billed. */
export interface Bill {
  /** The amount of each day (UTC) that the bill names, in billionths of a dollar. */
  days: ReadonlyMap<string, number>;
  /** How far the amounts reach, where the bill says so. */
  asOf?: string;
}

type Reader = (body: string) => Bill;

export const readOpenAiCosts: Reader = () => ({ days: new Map() });
export const readAnthropicCosts: Reader = () => ({ days: new Map() });
export const readSpaceXsiUsage: Reader = () => ({ days: new Map() });
export const readCloudflareUsage: Reader = () => ({ days: new Map() });
