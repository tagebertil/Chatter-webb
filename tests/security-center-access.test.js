import test from 'node:test';
import assert from 'node:assert/strict';
import { hasActiveOwnerAccess } from '../supabase/functions/_shared/security-center-access.js';

test('only an authenticated active OWNER passes the server authorization rule', () => {
	assert.equal(hasActiveOwnerAccess({ id: 'owner-id' }, 'OWNER', 'active'), true);
	assert.equal(hasActiveOwnerAccess({ id: 'admin-id' }, 'ADMIN', 'active'), false);
	assert.equal(hasActiveOwnerAccess({ id: 'user-id' }, 'USER', 'active'), false);
	assert.equal(hasActiveOwnerAccess({ id: 'owner-id' }, 'OWNER', 'suspended'), false);
	assert.equal(hasActiveOwnerAccess(null, 'OWNER', 'active'), false);
	assert.equal(hasActiveOwnerAccess(undefined, 'OWNER', 'active'), false);
});
