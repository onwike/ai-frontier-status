/** What a Wrangler file says about the addresses and the storage of its Worker. */
export interface Deploy {
  workers_dev?: boolean | undefined;
  preview_urls?: boolean | undefined;
  route?: unknown;
  routes?: readonly unknown[] | undefined;
  kv_namespaces?: readonly { binding: string; id?: string | undefined }[];
}

/** The addresses that lead around Access or to the collector. One that a file leaves out counts as on. */
export function openAddresses(admin: Deploy, collector: Deploy): string[] {
  const hasDomain = admin.route !== undefined || (admin.routes ?? []).length > 0;
  return [
    ...(admin.preview_urls !== false ? ["The admin has preview URLs on."] : []),
    ...(hasDomain && admin.workers_dev !== false
      ? ["The admin has workers.dev on beside a domain of its own."]
      : []),
    ...(collector.workers_dev !== false ? ["The collector has workers.dev on."] : []),
    ...(collector.preview_urls !== false ? ["The collector has preview URLs on."] : []),
  ];
}

/** Where the Workers of an environment don't share their storage. Wrangler makes a new store for a binding without an id. */
export function unsharedStorage(workers: Readonly<Record<string, Deploy>>): string[] {
  const ids = new Map<string, Set<string>>();
  const lines = Object.entries(workers).flatMap(([name, { kv_namespaces = [] }]) =>
    kv_namespaces.flatMap(({ binding, id }) => {
      if (!id) return [`The ${name} has no id for ${binding}.`];
      ids.set(binding, (ids.get(binding) ?? new Set()).add(id));
      return [];
    }),
  );
  const split = [...ids].filter(([, { size }]) => size > 1);
  return [...lines, ...split.map(([binding]) => `The Workers have different ids for ${binding}.`)];
}
