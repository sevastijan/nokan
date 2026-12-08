/**
 * Checks a sender domain's SPF, DKIM and DMARC records before a mailbox may
 * send. Missing DMARC blocks sending: Gmail and Yahoo filter such mail hard.
 *
 * @module server/outreach/dns
 */

import { resolveTxt } from 'node:dns/promises';

/** Result of a domain check. */
export interface DomainCheck {
     domain: string;
     spf: boolean;
     dkim: boolean;
     dmarc: boolean;
     /** DMARC policy (none, quarantine, reject) when found. */
     dmarcPolicy: string | null;
     /** Whether the mailbox may send. */
     ok: boolean;
     /** Polish sentences on what to fix. */
     problems: string[];
}

/** Resolves TXT records; injectable for tests. */
export type TxtResolver = (name: string) => Promise<string[][]>;

/**
 * TXT records of a name joined per record; [] when the name has none.
 *
 * @param resolve - Resolver.
 * @param name - DNS name.
 * @returns Records.
 */
async function txt(resolve: TxtResolver, name: string): Promise<string[]> {
     try {
          return (await resolve(name)).map((parts) => parts.join(''));
     } catch {
          return [];
     }
}

/**
 * Checks a domain.
 *
 * @param domain - Sender domain, e.g. heywesele.pl.
 * @param dkimSelectors - DKIM selectors to try (Google Workspace uses "google").
 * @param resolve - TXT resolver.
 * @returns What is set up and what is missing.
 */
export async function checkSenderDomain(domain: string, dkimSelectors: string[] = ['google'], resolve: TxtResolver = resolveTxt): Promise<DomainCheck> {
     const [root, dmarcRecords, ...dkimRecords] = await Promise.all([
          txt(resolve, domain),
          txt(resolve, `_dmarc.${domain}`),
          ...dkimSelectors.map((s) => txt(resolve, `${s}._domainkey.${domain}`)),
     ]);
     const spf = root.some((r) => /^v=spf1\b/i.test(r));
     const dmarcRecord = dmarcRecords.find((r) => /^v=DMARC1\b/i.test(r)) ?? null;
     const dkim = dkimRecords.some((records) => records.some((r) => /v=DKIM1|p=/i.test(r)));
     const dmarcPolicy = dmarcRecord ? (/\bp=(\w+)/i.exec(dmarcRecord)?.[1]?.toLowerCase() ?? null) : null;
     const problems: string[] = [];
     if (!spf) problems.push(`Brak rekordu SPF dla ${domain}`);
     if (!dkim) problems.push(`Brak klucza DKIM (selektor ${dkimSelectors.join(', ')}) dla ${domain}`);
     if (!dmarcRecord) problems.push(`Brak DMARC: dodaj TXT _dmarc.${domain} = v=DMARC1; p=none;`);
     return { domain, spf, dkim, dmarc: !!dmarcRecord, dmarcPolicy, ok: spf && !!dmarcRecord, problems };
}
