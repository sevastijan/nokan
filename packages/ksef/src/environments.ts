/**
 * KSeF 2.0 environments and their API base URLs.
 *
 * @module ksef/environments
 */

/** test: fictitious data, demo: pre-production, prod: legally binding invoices. */
export type KsefEnvironment = 'test' | 'demo' | 'prod';

/** API base URL of each environment (KSeF API 2.0). */
export const KSEF_API_URLS: Readonly<Record<KsefEnvironment, string>> = {
     test: 'https://api-test.ksef.mf.gov.pl/v2',
     demo: 'https://api-demo.ksef.mf.gov.pl/v2',
     prod: 'https://api.ksef.mf.gov.pl/v2',
};

/**
 * @param value - Anything.
 * @returns Whether it names an environment.
 */
export function isKsefEnvironment(value: unknown): value is KsefEnvironment {
     return value === 'test' || value === 'demo' || value === 'prod';
}
