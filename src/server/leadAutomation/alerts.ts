/**
 * Tells the workspace owners that an automatic message did not go out: in the app, by push and by e-mail.
 *
 * @module server/leadAutomation/alerts
 */

import type { Db } from '@/server/db/client';
import { getAppUrl } from '@/app/lib/oauth/config';
import { sendPushSafely } from '@/server/services/push';
import { leadMailRecipients } from '@/server/services/leadRecipients';
import { sendEmail } from '@/server/newsletter/resend';
import { esc } from '@/server/outreach/publicPage';

/** What went wrong and where to look. */
export interface LeadAlert {
     title: string;
     body: string;
     /** Path inside the app. */
     link: string;
     /** Source of the lead or funnel; decides which address gets the e-mail. */
     source?: string | null;
}

/** Sends an alert; must not throw. */
export type LeadAlerter = (db: Db, alert: LeadAlert) => Promise<void>;

/** Default alerter. Each way is best effort, so one that fails does not silence the others. */
export const alertOwners: LeadAlerter = async (db, { title, body, link, source }) => {
     try {
          const owners = await db.users.findMany({ where: { role: 'OWNER' }, select: { id: true } });
          await db.notifications.createMany({ data: owners.map((o) => ({ user_id: o.id, type: 'new_submission', message: `${title}: ${body}`, link, read: false })) });
          for (const owner of owners) {
               await sendPushSafely(db, { userId: owner.id, title, body, url: link, tag: `lead-message-${link}`, type: 'notification' });
          }
          const apiKey = process.env.RESEND_API_KEY;
          const from = process.env.EMAIL_FROM;
          if (!apiKey || !from) return;
          const url = `${getAppUrl()}${link}`;
          for (const to of await leadMailRecipients(db, source)) {
               await sendEmail(apiKey, { from, to: [to], subject: title, html: `<p>${esc(body)}</p><p><a href="${esc(url)}">Otwórz w Nokanie</a></p>`, text: `${body}\n\n${url}` }).catch((err) => console.error('[leads] alert e-mail failed', err));
          }
     } catch (err) {
          console.error('[leads] alert failed', err);
     }
};
