/**
 * XSD validation of FA(3) XML against the pinned schema in schemas/fa3, with
 * xmllint compiled to WebAssembly (no native build, no network).
 *
 * @module ksef/fa3/validate
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { validateXML } from 'xmllint-wasm';

/** Schema files, main one first. */
const FILES = ['schemat_FA3_v1-0E.xsd', 'StrukturyDanych_v10-0E.xsd', 'ElementarneTypyDanych_v10-0E.xsd', 'KodyKrajow_v10-0E.xsd'] as const;

/** Result of a validation. */
export interface Fa3ValidationResult {
     valid: boolean;
     /** xmllint messages, e.g. "Element 'P_2': This element is not expected." */
     errors: string[];
}

let schemaCache: Promise<Array<{ fileName: string; contents: string }>> | null = null;

/**
 * Directory of the pinned schema. KSEF_SCHEMA_DIR overrides it for bundled deployments.
 *
 * @returns Absolute directory.
 */
export function fa3SchemaDir(): string {
     return process.env.KSEF_SCHEMA_DIR ?? path.join(process.cwd(), 'packages', 'ksef', 'schemas', 'fa3');
}

/**
 * @returns The schema files, read once.
 */
function loadSchema() {
     schemaCache ??= Promise.all(FILES.map(async (fileName) => ({ fileName, contents: await readFile(path.join(fa3SchemaDir(), fileName), 'utf8') })));
     return schemaCache;
}

/**
 * Validates an invoice against FA(3).
 *
 * @param xml - Invoice XML.
 * @returns Whether it is valid, with xmllint's messages.
 */
export async function validateFa3(xml: string): Promise<Fa3ValidationResult> {
     const [main, ...rest] = await loadSchema();
     const result = await validateXML({ xml: { fileName: 'invoice.xml', contents: xml }, schema: main, preload: rest });
     return { valid: result.valid, errors: result.errors.map((e) => e.message.trim()) };
}
