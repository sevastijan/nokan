/**
 * Runs the outreach scheduler, newsletter sending and automatic lead messages every minute inside the Next.js server process
 * (Nokan has one container and no cron). Several instances are safe: the
 * planner takes a Postgres advisory lock and leases what it plans.
 *
 * Set OUTREACH_SCHEDULER=off to disable it.
 *
 * @module server/outreach/schedulerLoop
 */

import { getDb } from '@/server/db/client';
import { runOutreachTick } from './scheduler';
import { runNewsletterTick } from '@/server/newsletter/issues';
import { runLeadAutomationTick } from '@/server/leadAutomation/runner';

const INTERVAL_MS = 60_000;
let timer: NodeJS.Timeout | null = null;
let running = false;

/**
 * One guarded tick: skips when the previous one is still running and never throws.
 */
async function tick(): Promise<void> {
     if (running) return;
     running = true;
     try {
          // First and on its own: a lead waits minutes, and trouble in one module must not stop another
          const leads = await runLeadAutomationTick(getDb());
          if (leads.enrolled || leads.sent || leads.failed) console.info('[leads] tick', leads);
     } catch (err) {
          console.error('[leads] tick failed', err);
     }
     try {
          const result = await runOutreachTick(getDb());
          if (result.sent || result.failed || result.paused.length || result.inbox.replies || result.inbox.bounces) console.info('[outreach] tick', result);
          const newsletter = await runNewsletterTick(getDb());
          if (newsletter.sent || newsletter.failed || newsletter.finished.length || newsletter.started.length) console.info('[newsletter] tick', newsletter);
     } catch (err) {
          console.error('[outreach] tick failed', err);
     } finally {
          running = false;
     }
}

/**
 * Starts the loop once per process.
 */
export function startOutreachScheduler(): void {
     if (timer || process.env.OUTREACH_SCHEDULER === 'off') return;
     timer = setInterval(() => void tick(), INTERVAL_MS);
     timer.unref();
}
