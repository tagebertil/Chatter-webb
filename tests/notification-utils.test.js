import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageDedupe, notificationDefaults, notificationMessage, unreadTotal } from '../notification-utils.js';

test('notification preferences default on except desktop permission', () => {
	assert.deepEqual(notificationDefaults({}), { enabled: true, sound: true, desktop: false });
	assert.deepEqual(notificationDefaults({ notifications_enabled: false, notification_sound: false, desktop_notifications: true }), { enabled: false, sound: false, desktop: true });
});

test('unread count includes both direct messages and rooms', () => {
	assert.equal(unreadTotal([{ unread_count: 2 }, { unread_count: '3' }], [{ unread_count: 4 }]), 9);
});

test('message dedupe ignores repeats and bounds its memory', () => {
	const seen = createMessageDedupe(2);
	assert.equal(seen('a'), true);
	assert.equal(seen('a'), false);
	seen('b');
	seen('c');
	assert.equal(seen('a'), true);
});

test('desktop notification body is clipped', () => {
	assert.equal(notificationMessage('  hello  '), 'hello');
	assert.equal(notificationMessage('12345', 4), '123…');
});
