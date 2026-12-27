export interface Env {
  TEAM_DOMAIN: string;
  POLICY_AUD: string;
}

const fetch: (
  request: Request<unknown, IncomingRequestCfProperties>,
  env: Env,
) => Promise<Response> = () => Promise.resolve(new Response(null, { status: 404 }));

export default { fetch };
