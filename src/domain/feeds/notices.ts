export interface Notice {
  id: string;
  title: string;
  startedAt: string;
  endedAt: string | null;
  components: readonly string[];
  steps: readonly Step[];
}

export interface Step {
  at: string;
  text: string;
}

const nothing: (body: string) => Notice[] = () => [];

export const HISTORY_READERS = {
  "google-cloud": nothing,
  spacexsi: nothing,
  statuspage: nothing,
};

export type HistoryFormat = keyof typeof HISTORY_READERS;
