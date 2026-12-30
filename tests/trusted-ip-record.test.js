import test from 'node:test';
import assert from 'node:assert/strict';
import { recordLastTrustedIp } from '../supabase/functions/_shared/trusted-ip-record.js';

test('registration and login write the trusted IP for the supplied auth user id', async () => {
	for (const action of ['register', 'login']) {
		const calls = [];
	const logs = [];
	const admin = { rpc: async (...args) => { calls.push(args); return { error: null }; } };
	const logger = { info: (...args) => logs.push(args), error: (...args) => logs.push(args) };
	const ok = await recordLastTrustedIp(admin, 'auth-user-id', '203.0.113.7', action, logger);
	assert.equal(ok, true);
	assert.deepEqual(calls, [['security_record_user_ip', { p_user_id: 'auth-user-id', p_client_ip: '203.0.113.7' }]]);
	assert.equal(logs[0][0], 'username-auth: trusted IP record RPC succeeded');
	assert.equal(JSON.stringify(logs).includes('203.0.113.7'), false);
	}
});

test('database and network write failures return false and never log the IP', async () => {
	const logs = [];
	const logger = { info: (...args) => logs.push(args), error: (...args) => logs.push(args) };
	const rpcError = await recordLastTrustedIp({ rpc: async () => ({ error: { code: 'PGRST202', message: 'details omitted' } }) }, 'id', '203.0.113.7', 'login', logger);
	const networkError = await recordLastTrustedIp({ rpc: async () => { throw new Error('network failure'); } }, 'id', '203.0.113.8', 'register', logger);
	assert.equal(rpcError, false);
	assert.equal(networkError, false);
	assert.equal(logs.some(([message]) => message === 'username-auth: trusted IP record RPC succeeded'), false);
	assert.equal(JSON.stringify(logs).includes('203.0.113.'), false);
});
