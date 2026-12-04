/**
 * Tests of @Midas mention detection.
 * Run: npm run test:ui
 *
 * @module tests/ui/agent-mention
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionsAgent } from '../../src/lib/agent-mention';

test('@Midas as a separate word, any case, counts as a mention', () => {
     for (const text of ['@Midas zerknij', 'hej @midas', '(@MIDAS)', 'zrób to,@Midas.', '@Midas']) assert.equal(mentionsAgent(text), true, text);
});

test('e-mails, longer words and plain names do not', () => {
     for (const text of ['mail@midas.pl', '@Midasowy', 'Midas zerknij', '@@Midas2', 'x@Midas']) assert.equal(mentionsAgent(text), false, text);
});
