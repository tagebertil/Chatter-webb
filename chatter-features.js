const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const topicDefaults = { friend_requests: true, reactions: true, mentions: true, stories: true, calls: true };
const topicLabels = { friend_requests: 'Vänförfrågningar', reactions: 'Reaktioner', mentions: 'Omnämnanden', stories: 'Nya stories', calls: 'Samtalshändelser' };
const activityLabels = { friend_request: 'skickade en vänförfrågan', friend_accepted: 'accepterade din vänförfrågan', reaction: 'reagerade på ditt meddelande', mention: 'nämnde dig i ett samtal', story: 'publicerade en story', call: 'samtalsaktivitet' };

export class ChatterFeatures {
	constructor(supabase, user, profile, onNavigate, toast, notificationOptions, topicSettings = {}) {
		this.supabase = supabase; this.user = user; this.profile = profile; this.onNavigate = onNavigate; this.toast = toast;
		this.notificationOptions = notificationOptions; this.topics = { ...topicDefaults, ...(topicSettings || {}) };
		this.channel = null; this.observer = null; this.stories = []; this.storyOwnerGroups = []; this.viewerGroup = []; this.viewerIndex = 0;
		this.handleClick = this.handleClick.bind(this); this.handleChange = this.handleChange.bind(this);
		this.handleSubmit = this.handleSubmit.bind(this);
	}

	start() {
		document.addEventListener('click', this.handleClick);
		document.addEventListener('change', this.handleChange);
		document.addEventListener('submit', this.handleSubmit);
		this.observer = new MutationObserver(() => { this.ensureStoryRail(); this.ensureTopicSettings(); });
		this.observer.observe(document.querySelector('#app-content'), { childList: true, subtree: true });
		this.channel = this.supabase.channel(`activity:${this.user.id}`)
			.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_notifications', filter: `recipient_id=eq.${this.user.id}` }, () => this.refreshBadge())
			.subscribe();
		this.refreshBadge(); this.loadStories().then(() => this.ensureStoryRail(true)).catch(error => this.toast(error.message));
	}

	async stop() {
		document.removeEventListener('click', this.handleClick);
		document.removeEventListener('change', this.handleChange);
		document.removeEventListener('submit', this.handleSubmit);
		this.observer?.disconnect(); this.observer = null;
		if (this.channel) await this.supabase.removeChannel(this.channel);
		this.channel = null;
		document.querySelectorAll('.activity-center, .story-modal').forEach(node => node.remove());
	}

	async refreshBadge() {
		const { count, error } = await this.supabase.from('activity_notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', this.user.id).is('read_at', null);
		if (error) return;
		const button = document.querySelector('.notification-button');
		if (!button) return;
		button.setAttribute('aria-label', count ? `Aktivitetscenter, ${count} olästa` : 'Aktivitetscenter');
		button.title = count ? `${count} olästa aktiviteter` : 'Aktivitetscenter';
		const dot = button.querySelector('i');
		if (dot) { dot.classList.toggle('has-unread', Boolean(count)); dot.dataset.unreadCount = String(count || 0); }
	}

	async loadStories() {
		const { data, error } = await this.supabase.from('stories')
			.select('id,user_id,media_type,media_path,caption,created_at,expires_at,profiles(username,display_name,avatar_url)')
			.gt('expires_at', new Date().toISOString()).order('created_at', { ascending: true }).limit(100);
		if (error) throw error;
		const rows = data || [];
		if (!rows.length) { this.stories = []; this.storyOwnerGroups = []; return; }
		const paths = rows.map(row => row.media_path);
		const { data: signed, error: signedError } = await this.supabase.storage.from('stories').createSignedUrls(paths, 3600);
		if (signedError) throw signedError;
		const signedByPath = new Map((signed || []).map(item => [item.path, item.signedUrl]));
		const storyIds = rows.map(row => row.id), mine = rows.filter(row => row.user_id === this.user.id).map(row => row.id);
		const [{ data: seenRows }, { data: viewRows }] = await Promise.all([
			this.supabase.from('story_views').select('story_id').eq('viewer_id', this.user.id).in('story_id', storyIds),
			mine.length ? this.supabase.from('story_views').select('story_id,viewer_id,viewed_at,profiles(username,display_name)').in('story_id', mine) : Promise.resolve({ data: [] }),
		]);
		const seen = new Set((seenRows || []).map(row => row.story_id));
		const viewsByStory = new Map();
		for (const row of viewRows || []) { if (!viewsByStory.has(row.story_id)) viewsByStory.set(row.story_id, []); viewsByStory.get(row.story_id).push(row); }
		this.stories = rows.map(row => ({ ...row, signedUrl: signedByPath.get(row.media_path), seen: seen.has(row.id), views: viewsByStory.get(row.id) || [] }));
		const grouped = new Map();
		for (const story of this.stories) { if (!grouped.has(story.user_id)) grouped.set(story.user_id, []); grouped.get(story.user_id).push(story); }
		this.storyOwnerGroups = [...grouped.values()].map(items => ({ userId: items[0].user_id, profile: items[0].profiles, items, unseen: items.some(item => !item.seen) }));
	}

	ensureStoryRail(force = false) {
		const hero = document.querySelector('#app-content .hero-panel');
		if (!hero) return;
		const oldRail = document.querySelector('#story-rail');
		if (oldRail && !force) return;
		oldRail?.remove();
		const rail = document.createElement('section'); rail.id = 'story-rail'; rail.className = 'story-rail'; rail.setAttribute('aria-label', 'Stories från dig och dina vänner');
		const own = this.storyOwnerGroups.find(group => group.userId === this.user.id);
		rail.innerHTML = `<button class="story-add" type="button" data-story-create><span class="story-avatar">＋</span><strong>Din story</strong><small>${own ? 'Lägg till' : 'Dela en stund'}</small></button>${this.storyOwnerGroups.filter(group => group.userId !== this.user.id).map((group, index) => {
			const name = group.profile?.display_name || group.profile?.username || 'Vän';
			const image = group.profile?.avatar_url ? `<img src="${escape(group.profile.avatar_url)}" alt="">` : `<span>${escape(name.trim().slice(0, 1).toUpperCase())}</span>`;
			return `<button class="story-person ${group.unseen ? 'unseen' : ''}" type="button" data-story-group="${index}" aria-label="Visa story från ${escape(name)}"><span class="story-avatar">${image}</span><strong>${escape(name)}</strong><small>${group.items.length} ${group.items.length === 1 ? 'story' : 'stories'}</small></button>`;
		}).join('')}`;
		hero.before(rail);
	}

	ensureTopicSettings() {
		const panel = document.querySelector('#app-content .settings-panel');
		if (!panel || !panel.textContent.includes('Notiser') || panel.querySelector('#notification-topics')) return;
		const section = document.createElement('section'); section.id = 'notification-topics'; section.className = 'notification-topics';
		section.innerHTML = `<h3>Aktivitetscenter</h3><p>Välj vilka händelser som ska sparas i din aktivitetslista.</p>${Object.entries(topicLabels).map(([key, label]) => `<label class="setting-row setting-toggle"><span><strong>${label}</strong></span><input type="checkbox" data-notification-topic="${key}" ${this.topics[key] ? 'checked' : ''}></label>`).join('')}`;
		panel.append(section);
	}

	async showActivity() {
		document.querySelector('.activity-center')?.remove();
		const { data, error } = await this.supabase.from('activity_notifications')
			.select('id,actor_id,kind,entity_id,created_at,read_at,actor:profiles!activity_notifications_actor_id_fkey(username,display_name)')
			.eq('recipient_id', this.user.id).order('created_at', { ascending: false }).limit(50);
		if (error) return this.toast(error.message);
		const panel = document.createElement('section'); panel.className = 'activity-center'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Aktivitetscenter');
		panel.innerHTML = `<header><div><span class="eyebrow">DIN INKORG</span><h2>Aktivitetscenter</h2></div><div><button type="button" class="text-button" data-activity-read-all>Markera alla lästa</button><button type="button" class="icon-button" data-activity-close aria-label="Stäng">×</button></div></header><div class="activity-list">${(data || []).map(item => {
			const actor = item.actor?.display_name || item.actor?.username || 'En användare';
			return `<div class="activity-item ${item.read_at ? '' : 'unread'}" role="button" tabindex="0" data-activity-id="${item.id}" data-activity-kind="${item.kind}" data-activity-entity="${item.entity_id || ''}" data-activity-actor="${item.actor_id || ''}"><span class="activity-icon">${this.activityIcon(item.kind)}</span><span><strong>${escape(actor)}</strong> ${activityLabels[item.kind] || 'skapade en aktivitet'}<small>${new Date(item.created_at).toLocaleString('sv-SE')}</small></span><button type="button" class="activity-delete" data-activity-delete="${item.id}" aria-label="Ta bort notis">×</button></div>`;
		}).join('') || '<p class="empty-state">Du är helt ikapp. Nya händelser dyker upp här.</p>'}</div>`;
		document.body.append(panel);
	}

	activityIcon(kind) { return ({ friend_request: '＋', friend_accepted: '♡', reaction: '♥', mention: '@', story: '✦', call: '◉' })[kind] || '•'; }

	async openStoryGroup(index) {
		await this.loadStories();
		const group = this.storyOwnerGroups.filter(item => item.userId !== this.user.id)[index] || this.storyOwnerGroups.find(item => item.userId === this.user.id);
		if (!group?.items.length) return this.toast('Det finns inga aktiva stories att visa.');
		this.viewerGroup = group.items; this.viewerIndex = 0; this.showStory();
	}

	async showStory() {
		const story = this.viewerGroup[this.viewerIndex]; if (!story) return this.closeStory();
		if (story.user_id !== this.user.id && !story.seen) {
			const { error } = await this.supabase.from('story_views').insert({ story_id: story.id, viewer_id: this.user.id });
			if (error && error.code !== '23505') this.toast(error.message); else story.seen = true;
		}
		let modal = document.querySelector('.story-modal'); if (!modal) { modal = document.createElement('section'); modal.className = 'story-modal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); document.body.append(modal); }
		const owner = story.profiles?.display_name || story.profiles?.username || 'Story';
		const ageMinutes = Math.max(0, Math.floor((Date.now() - new Date(story.created_at).getTime()) / 60000));
		const age = ageMinutes < 60 ? `${ageMinutes} min sedan` : `${Math.floor(ageMinutes / 60)} tim sedan`;
		const viewers = story.user_id === this.user.id ? `<details class="story-viewers"><summary>${story.views.length} visningar</summary><div>${story.views.map(view => escape(view.profiles?.display_name || view.profiles?.username || 'Användare')).join(' · ') || 'Ingen har sett den ännu.'}</div></details>` : '';
		modal.innerHTML = `<div class="story-stage"><header><div><strong>${escape(owner)}</strong><small>${age} · ${this.viewerIndex + 1}/${this.viewerGroup.length}</small></div><button class="icon-button" type="button" data-story-close aria-label="Stäng story">×</button></header><div class="story-media">${story.media_type === 'video' ? `<video src="${escape(story.signedUrl)}" controls autoplay playsinline></video>` : `<img src="${escape(story.signedUrl)}" alt="Story från ${escape(owner)}">`}</div>${story.caption ? `<p class="story-caption">${escape(story.caption)}</p>` : ''}<footer>${viewers}${story.user_id === this.user.id ? `<button type="button" class="secondary-button" data-story-delete="${story.id}">Ta bort story</button>` : ''}<div><button type="button" class="secondary-button" data-story-prev ${this.viewerIndex === 0 ? 'disabled' : ''}>‹ Föregående</button><button type="button" class="primary-button" data-story-next>${this.viewerIndex === this.viewerGroup.length - 1 ? 'Stäng' : 'Nästa ›'}</button></div></footer></div>`;
		this.refreshBadge();
	}

	closeStory() { document.querySelector('.story-modal')?.remove(); this.loadStories().then(() => this.ensureStoryRail(true)).catch(() => {}); }

	showCreateStory() {
		const modal = document.createElement('section'); modal.className = 'story-modal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
		modal.innerHTML = `<form class="story-create-card" id="story-create-form"><header><div><span class="eyebrow">EN STUND I 24 TIMMAR</span><h2>Skapa story</h2></div><button type="button" class="icon-button" data-story-close aria-label="Stäng">×</button></header><label class="form-field"><span>Bild eller kort video</span><input name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" required><small>Bild max 10 MB. Video max 50 MB och 30 sekunder.</small></label><label class="form-field"><span>Kort text</span><textarea name="caption" maxlength="180" rows="3" placeholder="Lägg till en bildtext"></textarea></label><button class="primary-button" type="submit">Publicera story</button><p class="story-form-status" role="status"></p></form>`;
		document.body.append(modal);
	}

	async createStory(form) {
		const file = form.elements.media.files[0]; const caption = String(form.elements.caption.value || '').trim(); const status = form.querySelector('.story-form-status'); const submit = form.querySelector('[type="submit"]');
		if (!file) return;
		const video = file.type.startsWith('video/');
		if (video && file.size > 50 * 1024 * 1024) return this.toast('Videon får vara högst 50 MB.');
		if (!video && (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024)) return this.toast('Bilden måste vara JPG, PNG eller WebP och högst 10 MB.');
		if (video) {
			const url = URL.createObjectURL(file);
			try {
				const duration = await new Promise((resolve, reject) => { const player = document.createElement('video'); player.preload = 'metadata'; player.onloadedmetadata = () => resolve(player.duration); player.onerror = () => reject(new Error('Videon kunde inte läsas.')); player.src = url; });
				if (duration > 30) return this.toast('Videostories får vara högst 30 sekunder.');
			} finally { URL.revokeObjectURL(url); }
		}
		submit.disabled = true; status.textContent = 'Laddar upp…';
		const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]; const path = `${this.user.id}/${crypto.randomUUID()}.${extension}`;
		try {
			const { error: uploadError } = await this.supabase.storage.from('stories').upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false });
			if (uploadError) throw uploadError;
			const { error } = await this.supabase.from('stories').insert({ user_id: this.user.id, media_type: video ? 'video' : 'image', media_path: path, caption });
			if (error) { await this.supabase.storage.from('stories').remove([path]); throw error; }
			document.querySelector('.story-modal')?.remove(); this.toast('Din story publicerades.'); await this.loadStories(); this.ensureStoryRail(true);
		} catch (error) { status.textContent = error.message || 'Storyn kunde inte publiceras.'; this.toast(status.textContent); }
		finally { submit.disabled = false; }
	}

	async handleClick(event) {
		if (event.target.closest('.notification-button')) { event.preventDefault(); await this.showActivity(); return; }
		if (event.target.closest('[data-activity-close]')) { document.querySelector('.activity-center')?.remove(); return; }
		if (event.target.closest('[data-activity-read-all]')) {
			const { error } = await this.supabase.from('activity_notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', this.user.id).is('read_at', null);
			if (error) return this.toast(error.message); await this.showActivity(); await this.refreshBadge(); return;
		}
		const activityDelete = event.target.closest('[data-activity-delete]');
		if (activityDelete) { event.stopPropagation(); const { error } = await this.supabase.from('activity_notifications').delete().eq('id', activityDelete.dataset.activityDelete).eq('recipient_id', this.user.id); if (error) return this.toast(error.message); await this.showActivity(); await this.refreshBadge(); return; }
		const activity = event.target.closest('[data-activity-id]');
		if (activity) { const data = activity.dataset; await this.supabase.from('activity_notifications').update({ read_at: new Date().toISOString() }).eq('id', data.activityId).eq('recipient_id', this.user.id); document.querySelector('.activity-center')?.remove(); await this.refreshBadge(); await this.openActivityTarget(data); return; }
		if (event.target.closest('[data-story-create]')) { this.showCreateStory(); return; }
		const storyGroup = event.target.closest('[data-story-group]'); if (storyGroup) { await this.openStoryGroup(Number(storyGroup.dataset.storyGroup)); return; }
		if (event.target.closest('[data-story-close]')) { this.closeStory(); return; }
		if (event.target.closest('[data-story-prev]')) { this.viewerIndex = Math.max(0, this.viewerIndex - 1); await this.showStory(); return; }
		if (event.target.closest('[data-story-next]')) { if (this.viewerIndex >= this.viewerGroup.length - 1) return this.closeStory(); this.viewerIndex += 1; await this.showStory(); return; }
		const deleteStory = event.target.closest('[data-story-delete]');
		if (deleteStory) { const story = this.viewerGroup.find(item => item.id === deleteStory.dataset.storyDelete); if (!story || story.user_id !== this.user.id) return; const { error } = await this.supabase.from('stories').delete().eq('id', story.id).eq('user_id', this.user.id); if (error) return this.toast(error.message); const remove = await this.supabase.storage.from('stories').remove([story.media_path]); if (remove.error) this.toast('Storyn togs bort, men mediefilen kunde inte rensas från Storage.'); this.viewerGroup.splice(this.viewerIndex, 1); if (!this.viewerGroup.length) return this.closeStory(); this.viewerIndex = Math.min(this.viewerIndex, this.viewerGroup.length - 1); await this.showStory(); return; }
		const reaction = event.target.closest('[data-message-reaction]');
		if (reaction) {
			const { messageId, emoji } = reaction.dataset;
			const { data: existing, error: readError } = await this.supabase.from('message_reactions').select('emoji').eq('message_id', messageId).eq('user_id', this.user.id).eq('emoji', emoji).maybeSingle();
			if (readError) return this.toast(readError.message);
			const result = existing ? await this.supabase.from('message_reactions').delete().eq('message_id', messageId).eq('user_id', this.user.id).eq('emoji', emoji) : await this.supabase.from('message_reactions').insert({ message_id: messageId, user_id: this.user.id, emoji });
			if (result.error) return this.toast(result.error.message);
			window.dispatchEvent(new Event('chatter:refresh')); return;
		}
		const messageAction = event.target.closest('[data-message-action]');
		if (messageAction) {
			const action = messageAction.dataset.messageAction, id = messageAction.dataset.messageId;
			if (action === 'reply') {
				const form = document.querySelector('#app-content form[data-send-kind]'); if (!form) return;
				form.dataset.replyTo = id;
				form.querySelector('.reply-context')?.remove();
				const context = document.createElement('div'); context.className = 'reply-context'; context.innerHTML = `<span>Svarar på: <strong>${escape(messageAction.dataset.replyName || 'meddelande')}</strong> · ${escape(messageAction.dataset.replyBody || '')}</span><button type="button" class="icon-button" data-cancel-reply aria-label="Avbryt svar">×</button>`;
				form.prepend(context); form.querySelector('textarea')?.focus(); return;
			}
			if (action === 'edit') { const next = prompt('Redigera meddelandet', messageAction.dataset.messageBody || ''); if (next === null || !next.trim()) return; const { error } = await this.supabase.from('messages').update({ body: next.trim() }).eq('id', id).eq('sender_id', this.user.id); if (error) return this.toast(error.message); window.dispatchEvent(new Event('chatter:refresh')); return; }
			if (action === 'delete') { if (!confirm('Ta bort ditt meddelande?')) return; const { error } = await this.supabase.from('messages').delete().eq('id', id).eq('sender_id', this.user.id); if (error) return this.toast(error.message); window.dispatchEvent(new Event('chatter:refresh')); return; }
			if (action === 'pin') { const { error } = await this.supabase.rpc('set_message_pinned', { target_message: id, pin_message: messageAction.dataset.pinned !== 'true' }); if (error) return this.toast(error.message); window.dispatchEvent(new Event('chatter:refresh')); return; }
		}
		if (event.target.closest('[data-cancel-reply]')) { const form = event.target.closest('form[data-send-kind]'); if (form) { delete form.dataset.replyTo; form.querySelector('.reply-context')?.remove(); } return; }
	}

	async handleSubmit(event) {
		if (event.target.id !== 'story-create-form') return;
		event.preventDefault(); await this.createStory(event.target);
	}

	async handleChange(event) {
		const input = event.target.closest('[data-notification-topic]'); if (!input) return;
		const key = input.dataset.notificationTopic, before = this.topics[key]; this.topics[key] = input.checked;
		const { error } = await this.supabase.rpc('save_notification_topics', { topics: this.topics });
		if (error) { this.topics[key] = before; input.checked = before; this.toast(error.message); }
	}

	async openActivityTarget(data) {
		if (data.activityKind === 'friend_request' || data.activityKind === 'friend_accepted') return this.onNavigate('friends');
		if (data.activityKind === 'story') { await this.loadStories(); const index = this.storyOwnerGroups.filter(group => group.userId !== this.user.id).findIndex(group => group.items.some(item => item.id === data.activityEntity)); return this.openStoryGroup(Math.max(0, index)); }
		if (data.activityKind === 'call') return this.onNavigate('calls');
		if (!data.activityEntity) return;
		const { data: message } = await this.supabase.from('messages').select('id,room_id,conversation_id').eq('id', data.activityEntity).maybeSingle();
		if (!message) return this.toast('Det här meddelandet är inte längre tillgängligt.');
		this.onNavigate(message.room_id ? 'rooms' : 'messages', message.room_id || message.conversation_id);
	}
}

export { topicDefaults };
