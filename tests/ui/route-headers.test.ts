import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TFunction } from 'i18next';
import { getRouteHeader } from '../../src/components/layout/route-headers';

/** Translate stub: returns the key, the mailing headers do not use translations. */
const t = ((key: string) => key) as unknown as TFunction;

test('the mailing home is titled "Mailing" without parent crumbs', () => {
     const header = getRouteHeader('/outreach', t);
     assert.equal(header.title, 'Mailing');
     assert.deepEqual(header.crumbs, []);
});

test('a space keeps its title and sits under the "Mailing" crumb that links to /outreach', () => {
     const header = getRouteHeader('/outreach/ws-1', t);
     assert.equal(header.title, 'Przestrzeń');
     assert.deepEqual(header.crumbs, [{ label: 'Mailing', href: '/outreach' }]);
});

test('a campaign page is titled "Kampania" under the "Mailing" crumb', () => {
     const header = getRouteHeader('/outreach/ws-1/sequences/seq-1', t);
     assert.equal(header.title, 'Kampania');
     assert.deepEqual(header.crumbs, [{ label: 'Mailing', href: '/outreach' }]);
});
