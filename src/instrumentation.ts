/**
 * Next.js server start hook: starts background jobs of the Node.js runtime.
 *
 * @module instrumentation
 */

/**
 * Called once when the server starts.
 */
export async function register(): Promise<void> {
     if (process.env.NEXT_RUNTIME !== 'nodejs') return;
     const { startOutreachScheduler } = await import('@/server/outreach/schedulerLoop');
     startOutreachScheduler();
     const { startKsefWorker } = await import('@/server/invoicing/ksefWorkerLoop');
     startKsefWorker();
}
