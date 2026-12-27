export const TARGET_PERCENT = 99.5;

export interface PollTimes {
  scheduledAt: number;
  startedAt: number;
  finishedAt: number | null;
}

export interface Timing {
  expected: number;
  late: number;
  missed: number;
  hours: readonly { from: number; late: number; missed: number }[];
}

export const pollWindow: (
  first: number,
  now: number,
  every: number,
) => { from: number; to: number } = () => ({ from: 0, to: 0 });

export const pollTiming: (
  polls: readonly PollTimes[],
  window: { from: number; to: number },
  every: number,
) => Timing = () => ({ expected: 0, late: 0, missed: 0, hours: [] });

export const errorBudget: (
  expected: number,
  used: number,
) => { allowed: number; used: number; spent: boolean } = () => ({
  allowed: 0,
  used: 0,
  spent: false,
});

export const percentOf: (part: number, whole: number, decimals: number) => number | null = () => 0;
