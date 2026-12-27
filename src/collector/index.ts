export interface Env {
  DB: D1Database;
  RESEND_API_KEY: string;
  ALARM_RECIPIENT: string;
  /** The address of an outside check that raises its own alarm when the pings stop. */
  PING_URL: string;
}

const scheduled: (controller: ScheduledController, env: Env) => Promise<void> = () =>
  Promise.resolve();

export default { scheduled } satisfies ExportedHandler<Env>;
