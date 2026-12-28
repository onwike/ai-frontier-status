export const POLL_CRON = "*/5 * * * *";
export const WATCHDOG_CRON = "2-59/5 * * * *";
export const PROBE_CRON = "1-59/5 * * * *";
export const SUMMARY_CRON = "3-59/5 * * * *";
export const BILLS_CRON = "4 * * * *";
export const REAL_REQUEST_CRON = "9 * * * *";
export const PROCESSOR_TIME_CRON = "19 * * * *";
export const DAILY_CRON = "33 0 * * *";
/** Both runs read the same 24 hours, so one of them can fail. */
export const LOG_SCAN_CRON = "14,44 11 * * *";
