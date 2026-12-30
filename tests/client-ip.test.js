import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectTrustedClientIp, trustedClientIp } from '../supabase/functions/_shared/client-ip.js';

function headers(values = {}) {
	return new Headers(values);
}

test('uses only the Cloudflare-provided client IP header', () => {
	assert.equal(trustedClientIp(headers({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.99' })), '203.0.113.7');
	assert.equal(trustedClientIp(headers({ 'x-forwarded-for': '198.51.100.99' })), null);
});

test('accepts IPv6 and rejects invalid, chained, or network-range values', () => {
	assert.equal(trustedClientIp(headers({ 'cf-connecting-ip': '2001:DB8::1' })), '2001:db8::1');
	assert.equal(trustedClientIp(headers({ 'cf-connecting-ip': '256.1.2.3' })), null);
	assert.equal(trustedClientIp(headers({ 'cf-connecting-ip': '198.51.100.5, 10.0.0.1' })), null);
	assert.equal(trustedClientIp(headers({ 'cf-connecting-ip': '198.51.100.0/24' })), null);
});

test('diagnoses missing and invalid trusted headers without exposing the header value', () => {
	assert.deepEqual(inspectTrustedClientIp(headers()), { ip: null, status: 'missing' });
	assert.deepEqual(inspectTrustedClientIp(headers({ 'cf-connecting-ip': 'not-an-ip' })), { ip: null, status: 'invalid' });
	assert.deepEqual(inspectTrustedClientIp(headers({ 'cf-connecting-ip': '203.0.113.7' })), {
		ip: '203.0.113.7', status: 'accepted',
	});
});
