import test from 'node:test';
import assert from 'node:assert/strict';
import { clearDraftAfterSend, draftKeyForComposer, rememberDraft, restoreDraft } from '../message-drafts.js';

function composer(kind, id, value = '') {
	const textarea = { value };
	return {
		dataset: { sendKind: kind, id },
		textarea,
		querySelector: () => textarea,
	};
}

test('keeps a room draft through repeated render replacements', () => {
	const drafts = new Map();
	let form = composer('room', 'room-1', 'unfinished reply');
	rememberDraft(drafts, form);

	for (let i = 0; i < 20; i += 1) {
		form = composer('room', 'room-1');
		assert.equal(restoreDraft(drafts, form), true);
		assert.equal(form.textarea.value, 'unfinished reply');
		rememberDraft(drafts, form);
	}
});

test('keeps drafts separate while switching between rooms and conversations', () => {
	const drafts = new Map();
	const room = composer('room', 'room-1', 'room draft');
	const dm = composer('dm', 'conversation-1', 'private draft');
	rememberDraft(drafts, room);
	rememberDraft(drafts, dm);

	assert.equal(draftKeyForComposer(composer('room', 'room-1')), 'room:room-1');
	const restoredRoom = composer('room', 'room-1');
	const restoredDm = composer('dm', 'conversation-1');
	restoreDraft(drafts, restoredRoom);
	restoreDraft(drafts, restoredDm);
	assert.equal(restoredRoom.textarea.value, 'room draft');
	assert.equal(restoredDm.textarea.value, 'private draft');
});

test('clears only the exact draft that was sent, preserving newer typing', () => {
	const drafts = new Map([['room:room-1', 'message being sent']]);
	const liveTextarea = { value: 'message being sent plus new text' };
	drafts.set('room:room-1', liveTextarea.value);

	assert.equal(clearDraftAfterSend(drafts, 'room:room-1', 'message being sent', liveTextarea), false);
	assert.equal(liveTextarea.value, 'message being sent plus new text');
	assert.equal(drafts.get('room:room-1'), 'message being sent plus new text');

	liveTextarea.value = 'sent message';
	drafts.set('room:room-1', 'sent message');
	assert.equal(clearDraftAfterSend(drafts, 'room:room-1', 'sent message', liveTextarea), true);
	assert.equal(liveTextarea.value, '');
	assert.equal(drafts.get('room:room-1'), '');
});
