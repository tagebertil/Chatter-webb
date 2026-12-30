import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/202612200002_active_account_rpc_guards.sql', import.meta.url), 'utf8');

test('security-definer RPCs require an active caller before changing state', () => {
  for (const fn of ['start_direct_conversation', 'accept_friend_request', 'join_room', 'create_chat_room', 'mark_conversation_read', 'mark_room_read']) {
    const start = migration.indexOf(`function public.${fn}(`);
    assert.notEqual(start, -1, `${fn} is replaced by the hardening migration`);
    const next = migration.indexOf('create or replace function', start + 1);
    const body = migration.slice(start, next === -1 ? undefined : next);
    assert.match(body, /is_account_active\(\)/, `${fn} checks account status server-side`);
  }
});

test('unread counters return no private counts to suspended accounts', () => {
  assert.match(migration, /where auth\.uid\(\) is not null and public\.is_account_active\(\) and cp\.user_id=auth\.uid\(\)/i);
  assert.match(migration, /where auth\.uid\(\) is not null and public\.is_account_active\(\) and rm\.user_id=auth\.uid\(\)/i);
});
