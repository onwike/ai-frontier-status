/** What a Wrangler file says about the addresses of its Worker. */
export interface Deploy {
  workers_dev?: boolean | undefined;
  preview_urls?: boolean | undefined;
  route?: unknown;
  routes?: readonly unknown[] | undefined;
}

/** The addresses that lead around Access or to the collector. */
export const openAddresses: (admin: Deploy, collector: Deploy) => string[] = () => [];
