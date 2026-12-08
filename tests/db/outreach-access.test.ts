/**
 * Outreach spaces, members and permissions (NG-86). The guard test walks every
 * outreach procedure, so procedures added later are covered automatically.
 *
 * @module tests/db/outreach-access
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb, CallError } from './harness';
import { procedures } from '../../src/server/rpc/registry';

useTestDatabase();

/** Procedures any signed-in user may call; they reveal nothing about spaces they are not in. */
const OPEN_TO_ALL = new Set(['getOutreachAccess', 'getOutreachWorkspaces']);
/** Procedures that are deliberately public (no session), e.g. the unsubscribe page. */
const PUBLIC = new Set<string>(['getOutreachUnsubscribe', 'confirmOutreachUnsubscribe']);

test('outreach: owner creates a space and becomes its admin; slugs are unique', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'Hey Wesele Łódź', privacy_url: 'https://heywesele.pl/polityka' }, owner);
     assert.equal(ws.slug, 'hey-wesele-lodz');
     assert.equal(ws.my_role, 'admin');
     await expectStatus(call('createOutreachWorkspace', { name: 'hey wesele lodz' }, owner), 400);
     await expectStatus(call('createOutreachWorkspace', { name: 'X', privacy_url: 'javascript:alert(1)' }, owner), 400);

     const members = await call<any[]>('getOutreachMembers', ws.id, owner);
     assert.deepEqual(members.map((m) => [m.user.email, m.role]), [[owner.email, 'admin']]);
     const log = await call<any[]>('getOutreachAuditLog', ws.id, owner);
     assert.equal(log[0].action, 'workspace.created');
});

test('outreach: only members see a space; roles limit what they can do', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const manager = await createUser({ role: 'PROJECT_MANAGER' });
     const sender = await createUser();
     const outsider = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'FrostBase' }, owner);

     // Managers are not owners: no access and no creating spaces
     assert.deepEqual(await call('getOutreachAccess', undefined, manager), { allowed: false, canCreate: false });
     await expectStatus(call('createOutreachWorkspace', { name: 'Mine' }, manager), 403);
     assert.deepEqual(await call('getOutreachWorkspaces', undefined, manager), []);

     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email.toUpperCase(), role: 'sender' }, owner);
     await expectStatus(call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'viewer' }, owner), 400);
     await expectStatus(call('addOutreachMember', { workspaceId: ws.id, email: 'nobody@example.com', role: 'viewer' }, owner), 404);
     await expectStatus(call('addOutreachMember', { workspaceId: ws.id, email: outsider.email, role: 'superadmin' }, owner), 400);

     assert.deepEqual(await call('getOutreachAccess', undefined, sender), { allowed: true, canCreate: false });
     const mine = await call<any[]>('getOutreachWorkspaces', undefined, sender);
     assert.deepEqual(mine.map((w) => [w.name, w.my_role, w.member_count]), [['FrostBase', 'sender', 2]]);

     // Encrypted newsletter secrets never leave the server, not even as ciphertext
     await getDb().outreach_workspaces.update({ where: { id: ws.id }, data: { newsletter_resend_key: 'cipher', newsletter_webhook_secret: 'cipher' } });
     const [listed] = await call<any[]>('getOutreachWorkspaces', undefined, sender);
     assert.equal('newsletter_resend_key' in listed, false);
     assert.equal('newsletter_webhook_secret' in listed, false);
     assert.equal('newsletter_resend_key' in ws, false);

     // A sender cannot manage members or the space
     await expectStatus(call('getOutreachMembers', ws.id, sender), 403);
     await expectStatus(call('addOutreachMember', { workspaceId: ws.id, email: outsider.email, role: 'admin' }, sender), 403);
     await expectStatus(call('updateOutreachWorkspace', { id: ws.id, data: { name: 'X' } }, sender), 403);
     await expectStatus(call('deleteOutreachWorkspace', ws.id, sender), 403);

     // An outsider does not even learn that the space exists
     await expectStatus(call('getOutreachMembers', ws.id, outsider), 404);
     await expectStatus(call('updateOutreachWorkspace', { id: ws.id, data: { name: 'X' } }, outsider), 404);
});

test('outreach: a space keeps at least one admin member; changes are audited', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const ala = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'CA' }, owner);
     const [ownerMember] = await call<any[]>('getOutreachMembers', ws.id, owner);

     await expectStatus(call('removeOutreachMember', ownerMember.id, owner), 400);
     await expectStatus(call('updateOutreachMemberRole', { id: ownerMember.id, role: 'viewer' }, owner), 400);

     const alaMember = await call<any>('addOutreachMember', { workspaceId: ws.id, email: ala.email, role: 'admin' }, owner);
     // Ala, as admin, can now manage the space
     await call('updateOutreachWorkspace', { id: ws.id, data: { name: 'Centrum Automatyki', legal_footer: 'INTR Sp. z o.o.' } }, ala);
     await call('updateOutreachMemberRole', { id: ownerMember.id, role: 'viewer' }, ala);
     await expectStatus(call('removeOutreachMember', alaMember.id, ala), 400);
     await expectStatus(call('updateOutreachMemberRole', { id: alaMember.id, role: 'sender' }, owner), 400);

     const actions = (await call<any[]>('getOutreachAuditLog', ws.id, owner)).map((e) => e.action);
     assert.deepEqual(actions.sort(), ['member.added', 'member.role_changed', 'workspace.created', 'workspace.updated'].sort());

     await call('deleteOutreachWorkspace', ws.id, owner);
     assert.equal(await getDb().outreach_members.count(), 0);
});

test('outreach: every procedure refuses callers outside the space', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const outsider = await createUser({ role: 'PROJECT_MANAGER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'Guarded' }, owner);
     const [member] = await call<any[]>('getOutreachMembers', ws.id, owner);
     const anyId = member.id;

     const outreachNames = Object.keys(procedures).filter((n) => /Outreach|Newsletter/.test(n));
     assert.ok(outreachNames.length > 10);
     for (const name of outreachNames) {
          if (OPEN_TO_ALL.has(name) || PUBLIC.has(name)) continue;
          // Every shape of argument a procedure takes points at the guarded space or its rows
          const probes: unknown[] = [ws.id, anyId, { workspaceId: ws.id, id: anyId, sequenceId: anyId, mailboxId: anyId, listId: anyId, issueId: anyId, data: {} }, { id: ws.id, data: {} }];
          for (const args of probes) {
               try {
                    await call(name, args, outsider);
                    assert.fail(`${name} succeeded for an outsider with ${JSON.stringify(args)}`);
               } catch (err) {
                    if (!(err instanceof CallError)) throw err;
                    assert.ok([400, 403, 404].includes(err.status), `${name} answered ${err.status} ${err.message}`);
               }
          }
          // And nobody without a session gets in
          await expectStatus(call(name, ws.id, null), 401);
     }
});
