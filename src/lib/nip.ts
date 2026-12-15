/**
 * Polish tax id (NIP): normalisation and checksum, shared by the CRM form and
 * the server.
 *
 * @module lib/nip
 */

/** Checksum weights of the first nine digits. */
const WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7] as const;

/**
 * Strips spaces, dashes, dots and an optional "PL" prefix.
 *
 * @param value - NIP as typed, e.g. "PL 123-456-32-18".
 * @returns The digits, or the cleaned text when it is not all digits.
 */
export function normalizeNip(value: string): string {
     return value.replace(/[\s.-]/g, '').replace(/^PL/i, '');
}

/**
 * @param value - NIP in any common notation.
 * @returns Whether it has ten digits and a valid check digit.
 */
export function isValidNip(value: string): boolean {
     const nip = normalizeNip(value);
     if (!/^\d{10}$/.test(nip)) return false;
     const sum = WEIGHTS.reduce((acc, w, i) => acc + w * Number(nip[i]), 0);
     const check = sum % 11;
     return check !== 10 && check === Number(nip[9]);
}
