export interface Report {
  categories: Partial<Record<string, { score: number | null }>>;
  audits: Partial<Record<string, { numericValue?: number }>>;
}

export const misses: (report: Report, look: string) => string[] = () => [];
