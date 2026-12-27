/** What a Wrangler file says about the addresses of its Worker. */
export interface Deploy {
  workers_dev?: boolean | undefined;
  preview_urls?: boolean | undefined;
  route?: unknown;
  routes?: readonly unknown[] | undefined;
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
