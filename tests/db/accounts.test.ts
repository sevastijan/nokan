/**
 * Accounts: password registration and sign-in (hash kept in user_credentials)
 * and OAuth sign-in resolution.
 *
 * @module tests/db/accounts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, getDb } from './harness';
import { registerAccount, verifyPassword, resolveOAuthUser, RegistrationError } from '@/server/services/accounts';
import * as register from '@/app/api/auth/register/route';

useTestDatabase();

/**
 * @param promise - Operation
 * @param code - Expected registration error code
 */
async function rejectsWith(promise: Promise<unknown>, code: string): Promise<void> {
     await assert.rejects(promise, (err: unknown) => err instanceof RegistrationError && err.code === code);
}

test('register: lowercase e-mail, hash only in user_credentials, then password sign-in works', async () => {
     const { id } = await registerAccount(getDb(), { name: ' Ola ', email: ' Ola@Example.COM ', password: 'secret-123', confirmPassword: 'secret-123' });
     const user = await getDb().users.findUnique({ where: { id } });
     assert.equal(user?.email, 'ola@example.com');
     assert.equal(user?.name, 'Ola');
     const cred = await getDb().user_credentials.findUnique({ where: { user_id: id } });
     assert.ok(cred?.password_hash.startsWith('$2'));
     assert.notEqual(cred?.password_hash, 'secret-123');

     assert.equal((await verifyPassword(getDb(), 'OLA@example.com', 'secret-123'))?.id, id);
     assert.equal(await verifyPassword(getDb(), 'ola@example.com', 'wrong-pass'), null);
     assert.equal(await verifyPassword(getDb(), 'nobody@example.com', 'secret-123'), null);
});

test('register: validation and duplicates (password vs social account)', async () => {
     const ok = { name: 'A', email: 'a@example.com', password: 'longenough', confirmPassword: 'longenough' };
     await rejectsWith(registerAccount(getDb(), { ...ok, name: '' }), 'validation');
     await rejectsWith(registerAccount(getDb(), { ...ok, email: 'nope' }), 'invalid_email');
     await rejectsWith(registerAccount(getDb(), { ...ok, password: 'short', confirmPassword: 'short' }), 'validation');
     await rejectsWith(registerAccount(getDb(), { ...ok, confirmPassword: 'different!' }), 'validation');
     await registerAccount(getDb(), ok);
     await rejectsWith(registerAccount(getDb(), { ...ok, email: 'A@example.com' }), 'duplicate_email');
     await getDb().users.create({ data: { email: 'g@example.com', google_id: 'g-1' } });
     await rejectsWith(registerAccount(getDb(), { ...ok, email: 'g@example.com' }), 'oauth_account');
     // A social account has no password to sign in with
     assert.equal(await verifyPassword(getDb(), 'g@example.com', 'anything1'), null);

     const res = await register.POST(new Request('http://localhost/api/auth/register', { method: 'POST', body: JSON.stringify({ ...ok, email: 'a@example.com' }) }));
     assert.equal(res.status, 409);
     assert.deepEqual(await res.json(), { error: 'Email already exists', code: 'duplicate_email' });
});

test('OAuth: known provider id, link by e-mail, or create', async () => {
     const pw = await createUser({ email: 'seb@example.com' });
     assert.equal(await resolveOAuthUser(getDb(), 'google', { providerAccountId: 'g-1', email: 'SEB@example.com' }), pw.id);
     assert.equal((await getDb().users.findUnique({ where: { id: pw.id } }))?.google_id, 'g-1');
     assert.equal(await resolveOAuthUser(getDb(), 'google', { providerAccountId: 'g-1', email: 'changed@example.com' }), pw.id);

     const newId = await resolveOAuthUser(getDb(), 'github', { providerAccountId: 'gh-7', email: 'New@Example.com', name: 'New', image: 'https://img' });
     const row = await getDb().users.findUnique({ where: { id: newId } });
     assert.equal(row?.email, 'new@example.com');
     assert.equal(row?.github_id, 'gh-7');
     await assert.rejects(resolveOAuthUser(getDb(), 'github', { providerAccountId: 'gh-8', email: null }));
});
