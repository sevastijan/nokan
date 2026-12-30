/**
 * Which leads belong to a scenario and what is known about them.
 *
 * @module server/leadAutomation/leads
 */

import type { Prisma } from '@/generated/prisma/client';
import type { Db } from '@/server/db/client';
import { dueTimes, type ScenarioTiming } from './schedule';

/** Relations needed to address and word a message. */
export const LEAD_INCLUDE = {
     crm_contacts: { select: { first_name: true, last_name: true, email: true, phone: true, consent_status: true } },
     crm_companies: { select: { name: true, email: true, phone: true } },
     _count: { select: { crm_activities: true } },
} satisfies Prisma.crm_dealsInclude;

/** A deal with {@link LEAD_INCLUDE}. */
export type LeadRow = Prisma.crm_dealsGetPayload<{ include: typeof LEAD_INCLUDE }>;

/**
 * Open deals of the scenario's funnel without any of its messages.
 *
 * @param scenario - Scenario.
 * @returns Prisma filter.
 */
export function freshLeadsWhere(scenario: { id: string; source_prefix: string }): Prisma.crm_dealsWhereInput {
     return {
          source: { startsWith: scenario.source_prefix, mode: 'insensitive' },
          stage: { notIn: ['won', 'lost'] },
          lead_messages: { none: { scenario_id: scenario.id } },
     };
}

/**
 * @param lead - Deal.
 * @returns Whether somebody has already dealt with this lead: a promise to call would make no sense.
 */
export function isContacted(lead: Pick<LeadRow, 'stage' | 'first_contact_at' | '_count'>): boolean {
     return lead.stage !== 'lead' || !!lead.first_contact_at || lead._count.crm_activities > 0;
}

/**
 * Plans both messages for the given leads. Safe to repeat: a lead gets each message once.
 *
 * @param db - Prisma client.
 * @param scenario - Scenario.
 * @param leads - Deals with the moment to count the delays from.
 * @returns Number of messages planned.
 */
export async function planMessages(db: Db, scenario: ScenarioTiming & { id: string }, leads: Array<{ id: string; from: Date }>): Promise<number> {
     const data = leads.flatMap(({ id, from }) => {
          const due = dueTimes(scenario, from);
          return (['mail', 'sms'] as const).map((channel) => ({ scenario_id: scenario.id, deal_id: id, channel, due_at: due[channel] }));
     });
     if (!data.length) return 0;
     return (await db.lead_messages.createMany({ data, skipDuplicates: true })).count;
}
