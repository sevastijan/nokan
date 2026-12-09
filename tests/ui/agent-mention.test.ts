/**
 * Tests of agent mention detection (@Midas, @Calliope).
 * Run: npm run test:ui
 *
 * @module tests/ui/agent-mention
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentName, findAgent, mentionedAgents, mentionsAgent, waitingAgents } from '../../src/lib/agent-mention';

test('@Midas as a separate word, any case, counts as a mention', () => {
     for (const text of ['@Midas zerknij', 'hej @midas', '(@MIDAS)', 'zrób to,@Midas.', '@Midas']) assert.equal(mentionsAgent(text), true, text);
});

test('e-mails, longer words and plain names do not', () => {
     for (const text of ['mail@midas.pl', '@Midasowy', 'Midas zerknij', '@@Midas2', 'x@Midas']) assert.equal(mentionsAgent(text), false, text);
});

test('@Calliope is told apart from @Midas', () => {
     assert.deepEqual(mentionedAgents('@Calliope popraw'), ['calliope']);
     assert.deepEqual(mentionedAgents('@calliope i @MIDAS'), ['midas', 'calliope']);
     assert.deepEqual(mentionedAgents('kontakt@calliope.pl, @Calliopes'), []);
     assert.equal(mentionsAgent('@Calliope', 'midas'), false);
     assert.equal(mentionsAgent('@Calliope', 'calliope'), true);
     assert.equal(mentionsAgent('@Calliope'), true);
});

test('agent lookup and waiting state', () => {
     assert.equal(findAgent('@Calliope'), 'calliope');
     assert.equal(findAgent(' MIDAS '), 'midas');
     assert.equal(findAgent('nikt'), null);
     assert.equal(agentName('calliope'), 'Calliope');
     assert.equal(agentName(null), 'Midas');
     assert.deepEqual(waitingAgents({ mentioned_agents: ['midas', 'calliope'], handled_agents: ['midas'] }), ['calliope']);
     assert.deepEqual(waitingAgents({}), []);
});
