/**
 * A throwaway RSA key and self-signed certificate for the mock KSeF server,
 * generated with openssl for each test run, so no private key lives in the repo.
 *
 * @module tests/ksef/mockKeys
 */

import { selfSignedCertificate } from '../../packages/ksef/src/testing/certificate';

/**
 * @returns PEM private key and the Base64 DER certificate.
 */
export function generateMockKeys(): { privateKeyPem: string; certificateBase64: string } {
     const { privateKeyPem, certificateBase64 } = selfSignedCertificate('/CN=Nokan mock KSeF');
     return { privateKeyPem, certificateBase64 };
}
