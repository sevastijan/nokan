/**
 * Throwaway RSA keys and self-signed certificates made with openssl, for tests
 * and for the KSeF TEST environment (which accepts self-signed certificates).
 * Nothing is written outside a temporary folder that is removed at once.
 *
 * @module ksef/testing/certificate
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** A key pair with its certificate. */
export interface SelfSignedCertificate {
     privateKeyPem: string;
     certificatePem: string;
     /** DER certificate in Base64, without PEM armour. */
     certificateBase64: string;
}

/**
 * @param subject - openssl subject, e.g. "/C=PL/CN=Test".
 * @param days - Validity in days.
 * @returns A fresh RSA-2048 key and its self-signed certificate.
 */
export function selfSignedCertificate(subject: string, days = 1): SelfSignedCertificate {
     const dir = mkdtempSync(path.join(tmpdir(), 'ksef-cert-'));
     try {
          const keyFile = path.join(dir, 'key.pem');
          const certFile = path.join(dir, 'cert.pem');
          execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyFile, '-out', certFile, '-days', String(days), '-subj', subject], { stdio: 'pipe' });
          const certificatePem = readFileSync(certFile, 'utf8');
          return {
               privateKeyPem: readFileSync(keyFile, 'utf8'),
               certificatePem,
               certificateBase64: certificatePem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, '').replace(/\s/g, ''),
          };
     } finally {
          rmSync(dir, { recursive: true, force: true });
     }
}

/**
 * Certificate of a natural person as KSeF TEST expects it: the NIP in
 * serialNumber as "TINPL-<nip>".
 *
 * @param nip - NIP the person acts for.
 * @returns Key and certificate.
 */
export function personalTestCertificate(nip: string): SelfSignedCertificate {
     return selfSignedCertificate(`/C=PL/GN=Jan/SN=Testowy/serialNumber=TINPL-${nip}/CN=Jan Testowy`);
}
