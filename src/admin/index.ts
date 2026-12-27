import { visitorOf, type Door } from "./access.ts";
import { HEADERS } from "./headers.ts";

export type Env = Door;

export default {
  async fetch(request, env) {
    const who = await visitorOf(request, env, new Date());
    return new Response(null, { status: who === null ? 403 : 404, headers: HEADERS });
  },
} satisfies ExportedHandler<Env>;
