/**
 * Minimal XAdES-BES signer for the KSeF `AuthTokenRequest`, for the TEST
 * environment where self-signed certificates are accepted. Production uses
 * KSeF tokens, so this lives under `testing` and is not exported by the
 * package index.
 *
 * Every signed fragment is written directly in exclusive-c14n form (no
 * whitespace, explicit end tags, namespace declarations where c14n puts them),
 * so the bytes that are digested are the bytes in the document.
 *
 * @module ksef/testing/xades
 */

import { createHash, createSign, X509Certificate } from 'node:crypto';

const NS = {
     ds: 'http://www.w3.org/2000/09/xmldsig#',
     xades: 'http://uri.etsi.org/01903/v1.3.2#',
} as const;

const AUTH_NS = 'http://ksef.mf.gov.pl/auth/token/2.0';
const EXC_C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const SHA256 = 'http://www.w3.org/2001/04/xmlenc#sha256';

/** Element of the tiny tree serialized in canonical form. */
interface Node {
     /** Prefixed name, e.g. "ds:Reference". */
     name: string;
     attrs?: Record<string, string>;
     children?: Node[];
     text?: string;
}

/**
 * @param name - Prefixed name.
 * @param attrsOrChildren - Attributes, children or text.
 * @param children - Children or text when attributes were given.
 * @returns Element node.
 */
function n(name: string, attrsOrChildren?: Record<string, string> | Node[] | string, children?: Node[] | string): Node {
     if (typeof attrsOrChildren === 'string') return { name, text: attrsOrChildren };
     if (Array.isArray(attrsOrChildren)) return { name, children: attrsOrChildren };
     return typeof children === 'string' ? { name, attrs: attrsOrChildren, text: children } : { name, attrs: attrsOrChildren, children };
}

/**
 * @param text - Text content.
 * @returns Text escaped as c14n requires.
 */
const escText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');

/**
 * @param value - Attribute value.
 * @returns Value escaped as c14n requires.
 */
const escAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;').replace(/\r/g, '&#xD;');

/**
 * Serializes a subtree in exclusive c14n form, as if it were the apex of the
 * canonicalized node set: each element declares its prefix unless an output
 * ancestor already did. Attributes carry no prefixes, so they sort by name.
 *
 * @param node - Subtree root.
 * @param declared - Prefixes declared by output ancestors.
 * @returns Canonical XML.
 */
function c14n(node: Node, declared: ReadonlySet<string> = new Set()): string {
     const prefix = node.name.split(':')[0] as keyof typeof NS;
     const inScope = new Set(declared);
     let open = `<${node.name}`;
     if (!inScope.has(prefix)) {
          open += ` xmlns:${prefix}="${NS[prefix]}"`;
          inScope.add(prefix);
     }
     for (const key of Object.keys(node.attrs ?? {}).sort()) open += ` ${key}="${escAttr(node.attrs![key])}"`;
     const body = node.text !== undefined ? escText(node.text) : (node.children ?? []).map((c) => c14n(c, inScope)).join('');
     return `${open}>${body}</${node.name}>`;
}

/**
 * @param data - Bytes or text.
 * @returns SHA-256 digest in base64.
 */
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('base64');

/**
 * @param cert - Certificate.
 * @returns Issuer as an RFC 4514 string (most specific RDN first).
 */
function issuerName(cert: X509Certificate): string {
     return cert.issuer
          .split('\n')
          .filter(Boolean)
          .reverse()
          .map((rdn) => rdn.replace(/([,+"\\<>;])/g, '\\$1'))
          .join(',');
}

/**
 * Builds the unsigned `AuthTokenRequest` in canonical form.
 *
 * @param challenge - From POST /auth/challenge.
 * @param nip - Context NIP.
 * @returns XML of the root element, without declaration.
 */
export function authTokenRequestXml(challenge: string, nip: string): string {
     return `<AuthTokenRequest xmlns="${AUTH_NS}"><Challenge>${escText(challenge)}</Challenge><ContextIdentifier><Nip>${escText(nip)}</Nip></ContextIdentifier><SubjectIdentifierType>certificateSubject</SubjectIdentifierType></AuthTokenRequest>`;
}

/**
 * Signs an `AuthTokenRequest` with an enveloped XAdES-BES signature
 * (RSA-SHA256, exclusive c14n).
 *
 * @param params.challenge - From POST /auth/challenge.
 * @param params.nip - Context NIP; the certificate must name it.
 * @param params.privateKeyPem - RSA private key, at least 2048 bits.
 * @param params.certificatePem - Certificate of that key.
 * @param params.signingTime - Defaults to now.
 * @returns Signed XML document.
 */
export function signAuthTokenRequest(params: { challenge: string; nip: string; privateKeyPem: string; certificatePem: string; signingTime?: Date }): string {
     const unsigned = authTokenRequestXml(params.challenge, params.nip);
     const cert = new X509Certificate(params.certificatePem);
     const sigId = 'Signature-1';
     const propsId = 'SignedProperties-1';

     const signedProperties = n('xades:SignedProperties', { Id: propsId }, [
          n('xades:SignedSignatureProperties', [
               n('xades:SigningTime', (params.signingTime ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z')),
               n('xades:SigningCertificate', [
                    n('xades:Cert', [
                         n('xades:CertDigest', [n('ds:DigestMethod', { Algorithm: SHA256 }, []), n('ds:DigestValue', digest(cert.raw))]),
                         n('xades:IssuerSerial', [n('ds:X509IssuerName', issuerName(cert)), n('ds:X509SerialNumber', BigInt(`0x${cert.serialNumber}`).toString())]),
                    ]),
               ]),
          ]),
     ]);

     const reference = (attrs: Record<string, string>, transforms: string[], value: string) =>
          n('ds:Reference', attrs, [n('ds:Transforms', transforms.map((t) => n('ds:Transform', { Algorithm: t }, []))), n('ds:DigestMethod', { Algorithm: SHA256 }, []), n('ds:DigestValue', value)]);

     const signedInfo = n('ds:SignedInfo', [
          n('ds:CanonicalizationMethod', { Algorithm: EXC_C14N }, []),
          n('ds:SignatureMethod', { Algorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256' }, []),
          reference({ URI: '' }, [`${NS.ds}enveloped-signature`, EXC_C14N], digest(unsigned)),
          reference({ Type: 'http://uri.etsi.org/01903#SignedProperties', URI: `#${propsId}` }, [EXC_C14N], digest(c14n(signedProperties))),
     ]);

     const signatureValue = createSign('RSA-SHA256').update(c14n(signedInfo)).sign(params.privateKeyPem, 'base64');
     const certBase64 = cert.raw.toString('base64');
     const signature = n('ds:Signature', { Id: sigId }, [
          signedInfo,
          n('ds:SignatureValue', signatureValue),
          n('ds:KeyInfo', [n('ds:X509Data', [n('ds:X509Certificate', certBase64)])]),
          n('ds:Object', [n('xades:QualifyingProperties', { Target: `#${sigId}` }, [signedProperties])]),
     ]);

     const closing = '</AuthTokenRequest>';
     return `<?xml version="1.0" encoding="UTF-8"?>\n${unsigned.slice(0, -closing.length)}${c14n(signature)}${closing}`;
}
