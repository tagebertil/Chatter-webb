import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationPath = new URL('../supabase/migrations/202612200001_server_content_moderation.sql', import.meta.url);
const migration = await readFile(migrationPath, 'utf8');

test('content moderation is enforced by database triggers on profile names and messages', () => {
  assert.match(migration, /before insert or update of username, display_name on public\.profiles/i);
  assert.match(migration, /before insert on public\.messages/i);
  assert.match(migration, /after insert on public\.messages/i);
  assert.match(migration, /moderation_removed boolean not null default false/i);
});

test('moderation evidence stays private and repeat violations suspend instead of deleting accounts', () => {
  assert.match(migration, /create table if not exists private\.content_moderation_events/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on private\.content_moderation_events from public, anon, authenticated, service_role/i);
  assert.match(migration, /recent_count >= 3/i);
  assert.match(migration, /set account_status = 'suspended'/i);
  assert.doesNotMatch(migration, /delete\s+from\s+auth\.users/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.profiles/i);
});
