export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.DISABLE_BACKGROUND_SCHEDULER !== 'true') {
    const { startBackgroundScheduler } = await import('./lib/scheduler');
    const intervalMs = Number(process.env.SCHEDULER_POLL_INTERVAL_MS || 30_000);
    startBackgroundScheduler(intervalMs);
  }
}
