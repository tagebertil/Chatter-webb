import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const headers = new Map(config.headers.flatMap(rule => rule.headers.map(({ key, value }) => [key.toLowerCase(), value])));

test('Vercel serves baseline browser security headers and a restrictive CSP', () => {
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.match(headers.get('content-security-policy'), /object-src 'none'/);
  assert.match(headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(headers.get('content-security-policy'), /wss:\/\/\*\.supabase\.co/);
  assert.match(headers.get('permissions-policy'), /camera=\(self\)/);
  assert.match(headers.get('permissions-policy'), /microphone=\(self\)/);
});
