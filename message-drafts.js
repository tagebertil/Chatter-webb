export function draftKeyForComposer(form) {
	return form?.dataset.sendKind && form?.dataset.id
		? `${form.dataset.sendKind}:${form.dataset.id}`
		: null;
}

export function rememberDraft(drafts, form) {
	const key = draftKeyForComposer(form);
	const textarea = form?.querySelector('textarea[name="message"]');
	if (key && textarea) drafts.set(key, textarea.value);
}

export function restoreDraft(drafts, form) {
	const key = draftKeyForComposer(form);
	const textarea = form?.querySelector('textarea[name="message"]');
	if (!key || !textarea || !drafts.has(key)) return false;
	textarea.value = drafts.get(key);
	return true;
}

export function clearDraftAfterSend(drafts, key, submittedDraft, textarea) {
	if (!key || drafts.get(key) !== submittedDraft) return false;
	drafts.set(key, '');
	if (textarea?.value === submittedDraft) textarea.value = '';
	return true;
}
