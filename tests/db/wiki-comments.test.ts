/**
 * Documentation comments: UI procedures, @Midas / @Calliope mentions and the MCP flow
 * agents use to find and answer them (also through the pre-existing
 * list_tasks / add_comment tools).
 *
 * @module tests/db/wiki-comments
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';
import { NokanRepository } from '@/app/lib/mcp/repository';
import type { McpContext } from '@/app/lib/mcp/tool';
import { addComment, listTasks } from '@/app/lib/mcp/tools/tasks';
import { listDocComments, listDocMentions, replyDocComment } from '@/app/lib/mcp/tools/docs';

useTestDatabase();

/**
 * @param user - Acting user
 * @returns MCP context for that user
 */
function mcpContext(user: { id: string; email: string }): McpContext {
     return { user: { id: user.id, email: user.email, name: null }, clientId: 'c', requestId: 'r', repo: new NokanRepository(getDb(), user.id), audit: async () => {}, notify: async () => {} };
}

/**
 * Seb owns a board with a page; Ola is a member; Obcy has no access.
 *
 * @returns Users, board and page
 */
async function seed() {
     const seb = await createUser({ name: 'Seb', email: 'seb@example.com' });
     const ola = await createUser({ name: 'Ola', email: 'ola@example.com' });
     const obcy = await createUser({ name: 'Obcy', email: 'obcy@example.com' });
     const board = await createBoard(seb, { title: 'Nokan Growth', members: [ola] });
     const page = await call<any>('createWikiBoardPage', { title: 'Plan', board_id: board.id }, seb);
     return { seb, ola, obcy, board, page };
}

test('threads: replies join the root, quote kept on roots, access and delete rules', async () => {
     const { seb, ola, obcy, page } = await seed();
     const root = await call<any>('createWikiComment', { page_id: page.id, content: 'Czy to ma sens?', quote: '  Krok 2: migracja  ' }, ola);
     assert.equal(root.quote, 'Krok 2: migracja');
     assert.equal(root.author.name, 'Ola');
     assert.equal(root.mentions_agent, false);

     const reply = await call<any>('createWikiComment', { page_id: page.id, parent_id: root.id, content: 'Tak', quote: 'ignored' }, seb);
     const nested = await call<any>('createWikiComment', { page_id: page.id, parent_id: reply.id, content: 'Ok' }, ola);
     assert.equal(reply.parent_id, root.id);
     assert.equal(reply.quote, null);
     assert.equal(nested.parent_id, root.id);

     const list = await call<any[]>('getWikiComments', page.id, seb);
     assert.deepEqual(list.map((c) => c.content), ['Czy to ma sens?', 'Tak', 'Ok']);

     await expectStatus(call('getWikiComments', page.id, obcy), 404);
     await expectStatus(call('createWikiComment', { page_id: page.id, content: 'x' }, obcy), 404);
     await expectStatus(call('createWikiComment', { page_id: page.id, content: '   ' }, seb), 400);

     const other = await call<any>('createWikiBoardPage', { title: 'Inna', board_id: page.board_id }, seb);
     await expectStatus(call('createWikiComment', { page_id: other.id, parent_id: root.id, content: 'x' }, seb), 400);

     // Only the author (or a manager) deletes; a root takes its replies along.
     const mine = await call<any>('createWikiComment', { page_id: page.id, content: 'Moje' }, ola);
     await expectStatus(call('deleteWikiComment', mine.id, seb), 403);
     await expectStatus(call('deleteWikiComment', mine.id, obcy), 404);
     await call('deleteWikiComment', root.id, ola);
     assert.deepEqual((await call<any[]>('getWikiComments', page.id, seb)).map((c) => c.content), ['Moje']);

     await call('resolveWikiThread', { id: mine.id, resolved: true }, seb);
     assert.ok((await call<any[]>('getWikiComments', page.id, seb))[0].resolved_at);
     await call('resolveWikiThread', { id: mine.id, resolved: false }, seb);
     assert.equal((await call<any[]>('getWikiComments', page.id, seb))[0].resolved_at, null);

     // Deleting the page deletes its comments.
     await call('deleteWikiPage', page.id, seb);
     assert.equal(await getDb().wiki_comments.count({ where: { page_id: page.id } }), 0);
});

test('@Midas mention reaches the agent through list_tasks "doc-mentions" and is closed by add_comment "doc-comment:<id>"', async () => {
     const { seb, ola, obcy, page } = await seed();
     await call('createWikiComment', { page_id: page.id, content: 'Bez wzmianki, mail@midas.pl' }, ola);
     const ask = await call<any>('createWikiComment', { page_id: page.id, content: '@midas rozpisz krok 3', quote: 'Krok 3' }, ola);
     assert.equal(ask.mentions_agent, true);

     const ctx = mcpContext(seb);
     const listed = await listTasks.execute({ query: 'doc-mentions' }, ctx);
     assert.equal(listed.isError, undefined);
     const items = (listed.structuredContent as any).items;
     assert.equal(items.length, 1);
     assert.equal(items[0].comment_id, ask.id);
     assert.equal(items[0].reply_task_id, `doc-comment:${ask.id}`);
     assert.equal(items[0].quote, 'Krok 3');
     assert.equal(items[0].board.title, 'Nokan Growth');
     assert.match(items[0].url, new RegExp(`/board/${page.board_id}/docs/${page.id}\\?comment=${ask.id}$`));
     assert.match(listed.content[0].text, /rozpisz krok 3/);

     // Same through the new tool; a stranger sees nothing.
     assert.equal(((await listDocMentions.execute({}, ctx)).structuredContent as any).items.length, 1);
     assert.equal(((await listDocMentions.execute({}, mcpContext(obcy))).structuredContent as any).items.length, 0);

     const answered = await addComment.execute({ task_id: `doc-comment:${ask.id.toUpperCase()}`, content: 'Krok 3: *najpierw testy*' }, ctx);
     assert.equal(answered.isError, undefined, answered.content[0].text);
     assert.match(answered.content[0].text, /Odpowiedziano w wątku/);

     const thread = await call<any[]>('getWikiComments', page.id, ola);
     const agentReply = thread.find((c) => c.source === 'mcp');
     assert.equal(agentReply.parent_id, ask.id);
     assert.equal(agentReply.mentions_agent, false);
     assert.ok(thread.find((c) => c.id === ask.id).agent_handled_at);
     assert.equal(((await listTasks.execute({ query: 'doc-mentions' }, ctx)).structuredContent as any).items.length, 0);

     // A new mention in the same thread waits again; reply_doc_comment answers it.
     const again = await call<any>('createWikiComment', { page_id: page.id, parent_id: ask.id, content: 'Dzięki @Midas, a krok 4?' }, seb);
     assert.equal(((await listDocMentions.execute({}, ctx)).structuredContent as any).items[0].thread.length, 3);
     await replyDocComment.execute({ comment_id: again.id, content: 'Krok 4 jutro.' }, ctx);
     assert.equal(((await listDocMentions.execute({}, ctx)).structuredContent as any).items.length, 0);

     const comments = await listDocComments.execute({ page_id: page.id }, ctx);
     assert.match(comments.content[0].text, /cytat: „Krok 3”/);

     // Outsiders cannot answer, bad references are rejected, tasks still work.
     const denied = await replyDocComment.execute({ comment_id: ask.id, content: 'x' }, mcpContext(obcy));
     assert.equal(denied.isError, true);
     assert.equal((await addComment.execute({ task_id: 'doc-comment:nope', content: 'x' }, ctx)).isError, true);
});

test('@Calliope has its own queue: Midas never sees it, replies close only the answering agent\'s mentions', async () => {
     const { seb, ola, page } = await seed();
     const ctx = mcpContext(seb);
     const forCalliope = await call<any>('createWikiComment', { page_id: page.id, content: '@Calliope popraw nagłówek' }, ola);
     assert.equal(forCalliope.mentions_agent, true);
     assert.deepEqual(forCalliope.mentioned_agents, ['calliope']);

     const items = async (args: Record<string, unknown>) => ((await listDocMentions.execute(args, ctx)).structuredContent as any).items;
     const viaTasks = async (query: string) => ((await listTasks.execute({ query }, ctx)).structuredContent as any).items;

     // Midas's flow (no agent given) stays empty; Calliope finds the mention both ways.
     assert.equal((await items({})).length, 0);
     assert.equal((await viaTasks('doc-mentions')).length, 0);
     assert.equal((await items({ agent: 'calliope' }))[0].comment_id, forCalliope.id);
     const listed = await listTasks.execute({ query: 'doc-mentions:Calliope' }, ctx);
     assert.equal((listed.structuredContent as any).items[0].agent, 'calliope');
     assert.match(listed.content[0].text, /wzmianek @Calliope/);
     assert.match(listed.content[0].text, /agent: "calliope"/);
     assert.equal((await listTasks.execute({ query: 'doc-mentions:nikt' }, ctx)).isError, true);

     // Both agents tagged: each answers its own part.
     const both = await call<any>('createWikiComment', { page_id: page.id, content: '@Midas sprawdź liczby, @calliope wygładź tekst' }, seb);
     assert.deepEqual(both.mentioned_agents, ['midas', 'calliope']);
     assert.equal((await items({})).length, 1);
     assert.equal((await items({ agent: 'calliope' })).length, 2);

     await addComment.execute({ task_id: `doc-comment:${both.id}`, content: 'Liczby OK.' }, ctx);
     let row = await getDb().wiki_comments.findUniqueOrThrow({ where: { id: both.id } });
     assert.deepEqual(row.handled_agents, ['midas']);
     assert.equal(row.agent_handled_at, null);
     assert.equal((await items({})).length, 0);
     assert.equal((await items({ agent: 'calliope' })).length, 2);

     await replyDocComment.execute({ comment_id: both.id, content: 'Tekst wygładzony.', agent: 'calliope' }, ctx);
     row = await getDb().wiki_comments.findUniqueOrThrow({ where: { id: both.id } });
     assert.deepEqual(row.handled_agents, ['midas', 'calliope']);
     assert.ok(row.agent_handled_at);

     // A Midas reply in Calliope's thread does not close Calliope's mention.
     await addComment.execute({ task_id: `doc-comment:${forCalliope.id}`, content: 'To dla Calliope.' }, ctx);
     assert.equal((await items({ agent: 'calliope' })).length, 1);
     await addComment.execute({ task_id: `doc-comment:${forCalliope.id}`, content: 'Poprawione.', agent: 'calliope' }, ctx);
     assert.equal((await items({ agent: 'calliope' })).length, 0);

     // Replies show which agent wrote them.
     const thread = await call<any[]>('getWikiComments', page.id, ola);
     const replies = thread.filter((c) => c.source === 'mcp').map((c) => [c.content, c.agent]);
     assert.deepEqual(replies, [
          ['Liczby OK.', 'midas'],
          ['Tekst wygładzony.', 'calliope'],
          ['To dla Calliope.', 'midas'],
          ['Poprawione.', 'calliope'],
     ]);
     assert.ok(thread.filter((c) => c.source === 'user').every((c) => c.agent === null));
});

test('threads pinned to a block: anchor kept on roots, reported to agents with the block text, deleted blocks flagged', async () => {
     const { seb, ola, page } = await seed();
     const content = [
          { id: 'h1', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Plan', styles: {} }], children: [] },
          { id: 'li1', type: 'bulletListItem', props: {}, content: [{ type: 'text', text: 'Krok ', styles: {} }, { type: 'link', href: 'https://x.pl', content: [{ type: 'text', text: 'drugi', styles: {} }] }], children: [{ id: 'nested', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'Szczegóły', styles: {} }], children: [] }] },
          { id: 'img1', type: 'image', props: { url: 'https://x.pl/a.png', caption: 'Schemat' }, children: [] },
     ];
     await call('updateWikiPage', { id: page.id, data: { content } }, seb);

     const onItem = await call<any>('createWikiComment', { page_id: page.id, content: '@Midas rozwiń', quote: 'Krok drugi', block_id: 'li1' }, ola);
     assert.equal(onItem.block_id, 'li1');
     const reply = await call<any>('createWikiComment', { page_id: page.id, parent_id: onItem.id, content: 'też @Midas', block_id: 'h1' }, seb);
     assert.equal(reply.block_id, null);
     await call('createWikiComment', { page_id: page.id, content: '@Midas podpis?', block_id: 'nested' }, ola);
     await call('createWikiComment', { page_id: page.id, content: '@Midas obrazek', block_id: 'img1' }, ola);
     await call('createWikiComment', { page_id: page.id, content: '@Midas a to?', block_id: 'gone' }, ola);
     await expectStatus(call('createWikiComment', { page_id: page.id, content: 'x', block_id: 'bad id"]' }, ola), 400);

     const res = await listTasks.execute({ query: 'doc-mentions' }, mcpContext(seb));
     const items = (res.structuredContent as any).items;
     const byText = Object.fromEntries(items.map((i: any) => [i.content, i.anchor]));
     assert.deepEqual(byText['@Midas rozwiń'], { id: 'li1', type: 'bulletListItem', text: 'Krok drugi', exists: true });
     assert.deepEqual(byText['też @Midas'], { id: 'li1', type: 'bulletListItem', text: 'Krok drugi', exists: true });
     assert.equal(byText['@Midas podpis?'].text, 'Szczegóły');
     assert.equal(byText['@Midas obrazek'].text, 'Schemat');
     assert.deepEqual(byText['@Midas a to?'], { id: 'gone', exists: false });
     assert.match(res.content[0].text, /Dotyczy elementu \(bulletListItem, blok li1\): „Krok drugi”/);
     assert.match(res.content[0].text, /usunięto ze strony \(blok gone\)/);

     const listed = await listDocComments.execute({ page_id: page.id }, mcpContext(seb));
     assert.match(listed.content[0].text, /element \(image\): „Schemat”/);
     assert.match(listed.content[0].text, /element usunięty \(blok gone\)/);
});
