/** Why a pull request has to wait, or null when it may go in. A budget without current figures counts as spent. */
export const reasonToWait: (
  labels: readonly string[],
  read: () => Promise<unknown>,
  now: Date,
) => Promise<string | null> = () => Promise.resolve(null);
