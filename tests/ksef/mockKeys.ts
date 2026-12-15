/**
 * A throwaway RSA key and self-signed certificate for the mock KSeF server,
 * generated with openssl for each test run, so no private key lives in the repo.
 *
 * @module tests/ksef/mockKeys
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * @returns PEM private key and the Base64 DER certificate.
 */
export function generateMockKeys(): { privateKeyPem: string; certificateBase64: string } {
     const dir = mkdtempSync(path.join(tmpdir(), 'ksef-mock-'));
     try {
          const keyFile = path.join(dir, 'key.pem');
          const certFile = path.join(dir, 'cert.pem');
          execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyFile, '-out', certFile, '-days', '1', '-subj', '/CN=Nokan mock KSeF'], { stdio: 'pipe' });
          const pem = readFileSync(certFile, 'utf8');
          return {
               privateKeyPem: readFileSync(keyFile, 'utf8'),
               certificateBase64: pem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, '').replace(/\s/g, ''),
          };
     } finally {
          rmSync(dir, { recursive: true, force: true });
     }
}
