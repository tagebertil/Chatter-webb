import test from 'node:test';
import assert from 'node:assert/strict';
import { isUuid, recordedIpResult } from '../supabase/functions/_shared/security-center-data.js';

test('user IP lookup accepts only a UUID target', () => {
	assert.equal(isUuid('2c08b29a-14b0-4e42-97b1-abcde1234567'), true);
	assert.equal(isUuid('../../profiles'), false);
	assert.equal(isUuid(123), false);
});

test('missing IP records stay explicitly missing and are never fabricated', () => {
	assert.deepEqual(recordedIpResult(null), { recorded: false });
	assert.deepEqual(recordedIpResult({ ip_address: null, recorded_at: null }), { recorded: false });
	assert.deepEqual(recordedIpResult({ ip_address: '198.51.100.25', recorded_at: '2026-11-17T10:00:00Z' }), {
		recorded: true,
		ip_address: '198.51.100.25',
		recorded_at: '2026-11-17T10:00:00Z',
	});
});
