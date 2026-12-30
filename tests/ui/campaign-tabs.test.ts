/**
 * Campaign tabs and the single primary action of the campaign view (NG-109).
 *
 * @module tests/ui/campaign-tabs
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN_TABS, campaignTabHref, parseCampaignTab, primaryAction, type CampaignTab } from '../../src/app/components/Outreach/campaignTabs';
import type { OutreachSequenceStatus } from '../../src/app/types/outreachTypes';

const TABS: CampaignTab[] = ['odbiorcy', 'maile', 'wysylka', 'wyniki'];

test('campaign tabs: four tabs in the order of work', () => {
     assert.deepEqual(CAMPAIGN_TABS.map((t) => t.id), TABS);
     assert.deepEqual(CAMPAIGN_TABS.map((t) => t.label), ['Odbiorcy', 'Maile', 'Wysyłka', 'Wyniki']);
});

test('campaign tabs: the tab comes from the address, unknown values open recipients', () => {
     for (const tab of TABS) assert.equal(parseCampaignTab(tab), tab);
     assert.equal(parseCampaignTab(null), 'odbiorcy');
     assert.equal(parseCampaignTab(undefined), 'odbiorcy');
     assert.equal(parseCampaignTab(''), 'odbiorcy');
     assert.equal(parseCampaignTab('ustawienia'), 'odbiorcy');
     assert.equal(parseCampaignTab('MAILE'), 'odbiorcy');
});

test('campaign tabs: links keep the tab in the query string', () => {
     assert.equal(campaignTabHref('ws1', 'seq1', 'maile'), '/outreach/ws1/sequences/seq1?tab=maile');
     assert.equal(campaignTabHref('ws1', 'seq1', 'odbiorcy'), '/outreach/ws1/sequences/seq1?tab=odbiorcy');
});

test('primary action: a draft leads through the tabs and starts on the last step', () => {
     assert.deepEqual(primaryAction('draft', 'odbiorcy', true), { kind: 'goto', tab: 'maile', label: 'Dalej: Maile' });
     assert.deepEqual(primaryAction('draft', 'maile', true), { kind: 'goto', tab: 'wysylka', label: 'Dalej: Wysyłka' });
     const start = primaryAction('draft', 'wysylka', true);
     assert.equal(start?.kind, 'status');
     assert.equal(start?.label, 'Uruchom wysyłkę');
     assert.equal(start?.kind === 'status' && start.status, 'active');
     assert.equal(primaryAction('draft', 'wyniki', true)?.label, 'Uruchom wysyłkę');
});

test('primary action: a sending campaign can only be paused, a paused one resumed', () => {
     for (const tab of TABS) {
          const pause = primaryAction('active', tab, true);
          assert.equal(pause?.label, 'Wstrzymaj');
          assert.equal(pause?.kind === 'status' && pause.status, 'paused');
          const resume = primaryAction('paused', tab, true);
          assert.equal(resume?.label, 'Wznów wysyłkę');
          assert.equal(resume?.kind === 'status' && resume.status, 'active');
     }
});

test('primary action: viewers get navigation only, archived campaigns nothing', () => {
     assert.equal(primaryAction('draft', 'odbiorcy', false)?.kind, 'goto');
     assert.equal(primaryAction('draft', 'maile', false)?.kind, 'goto');
     assert.equal(primaryAction('draft', 'wysylka', false), null);
     for (const status of ['active', 'paused'] as OutreachSequenceStatus[]) for (const tab of TABS) assert.equal(primaryAction(status, tab, false), null);
     for (const tab of TABS) assert.equal(primaryAction('archived', tab, true), null);
});
