const escapeHtml = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export class ChatterCalls {
	constructor(supabase, user, profile, onError = () => {}, getNotificationOptions = () => ({})) {
		this.supabase = supabase;
		this.user = user;
		this.profile = profile;
		this.onError = onError;
		this.getNotificationOptions = getNotificationOptions;
		this.callId = null;
		this.session = null;
		this.localStream = null;
		this.screenStream = null;
		this.cameraEnabledBeforeShare = null;
		this.peers = new Map();
		this.names = new Map([[user.id, profile.display_name || profile.username]]);
		this.participantChannel = null;
		this.signalChannel = null;
		this.inviteChannel = null;
		this.pendingCandidates = new Map();
		this.invites = new Set();
		this.mount();
	}

	mount() {
		this.inviteChannel = this.supabase.channel(`call-invites:${this.user.id}`)
			.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_participants', filter: `user_id=eq.${this.user.id}` }, payload => {
				if (payload.new?.status === 'invited') this.showInvite(payload.new.call_id).catch(error => this.fail(error));
			})
			.subscribe();
		this.loadPendingInvites().catch(error => this.fail(error));
		document.addEventListener('click', this.handleClick);
	}

	async loadPendingInvites() {
		const { data, error } = await this.supabase.from('call_participants').select('call_id').eq('user_id', this.user.id).eq('status', 'invited');
		if (error) throw error;
		for (const row of data || []) await this.showInvite(row.call_id);
	}

	handleClick = event => {
		const direct = event.target.closest('[data-call-user]');
		const room = event.target.closest('[data-call-room]');
		const accept = event.target.closest('[data-call-accept]');
		const decline = event.target.closest('[data-call-decline]');
		const control = event.target.closest('[data-call-control]');
		if (direct) this.startDirect(direct.dataset.callUser, direct.dataset.video === 'true').catch(error => this.fail(error));
		else if (room) this.startRoom(room.dataset.callRoom, room.dataset.video === 'true').catch(error => this.fail(error));
		else if (accept) this.accept(accept.dataset.callAccept).catch(error => this.fail(error));
		else if (decline) this.decline(decline.dataset.callDecline).catch(error => this.fail(error));
		else if (control) this.control(control.dataset.callControl).catch(error => this.fail(error));
	};

	async startDirect(targetUser, withVideo) {
		if (this.callId) throw new Error('Avsluta det aktiva samtalet först.');
		const stream = await this.acquireMedia(withVideo ? 'video' : 'audio');
		const { data: callId, error } = await this.supabase.rpc('create_direct_call', { target_user: targetUser, with_video: withVideo });
		if (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
		await this.enter(callId, stream);
	}

	async startRoom(roomId, withVideo) {
		if (this.callId) throw new Error('Avsluta det aktiva samtalet först.');
		const stream = await this.acquireMedia(withVideo ? 'video' : 'audio');
		const { data: callId, error } = await this.supabase.rpc('create_room_call', { target_room: roomId, with_video: withVideo });
		if (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
		await this.enter(callId, stream);
	}

	async showInvite(callId) {
		if (this.callId || this.invites.has(callId)) return;
		const { data: call, error } = await this.supabase.from('call_sessions').select('id,created_by,room_id,media_mode,status,created_at').eq('id', callId).maybeSingle();
		if (error || !call || call.status !== 'active') return;
		if (!call.room_id && Date.now() - Date.parse(call.created_at) > 120000) return;
		const { data: parts } = await this.supabase.from('call_participants').select('user_id,status').eq('call_id', callId);
		const callerId = call.created_by;
		const { data: person } = await this.supabase.from('profiles').select('username,display_name').eq('id', callerId).maybeSingle();
		const label = person?.display_name || person?.username || 'En användare';
		this.names.set(callerId, label);
		this.invites.add(callId);
		const card = document.createElement('aside');
		card.className = 'call-invite-card';
		card.dataset.callInvite = callId;
		card.innerHTML = `<strong>Inkommande ${call.media_mode === 'video' ? 'videosamtal' : 'röstsamtal'}</strong><span>${escapeHtml(label)} ringer${call.room_id ? ' till ett gruppsamtal' : ''}.</span><div><button class="secondary-button" type="button" data-call-decline="${callId}">Avvisa</button><button class="primary-button" type="button" data-call-accept="${callId}">Acceptera</button></div>`;
		document.body.append(card);
		if (this.getNotificationOptions().enabled && this.getNotificationOptions().desktop && 'Notification' in window && Notification.permission === 'granted') {
			try { new Notification(`Inkommande samtal från ${label}`, { body: call.media_mode === 'video' ? 'Videosamtal i CHATTER' : 'Röstsamtal i CHATTER' }); } catch { /* Browser notification is optional. */ }
		}
	}

	async accept(callId) {
		if (this.callId) throw new Error('Du har redan ett aktivt samtal.');
		await this.enter(callId);
		const { error } = await this.supabase.rpc('respond_to_call', { target_call: callId, accept_call: true });
		if (error) { await this.leaveRemote(); throw error; }
		document.querySelector(`[data-call-invite="${CSS.escape(callId)}"]`)?.remove();
		this.invites.delete(callId);
		await this.refreshParticipants();
	}

	async decline(callId) {
		const { error } = await this.supabase.rpc('respond_to_call', { target_call: callId, accept_call: false });
		if (error) throw error;
		document.querySelector(`[data-call-invite="${CSS.escape(callId)}"]`)?.remove();
		this.invites.delete(callId);
	}

	async acquireMedia(mode) {
		try { return await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' }); }
		catch (error) {
			if (mode === 'video') {
				try { const audio = await navigator.mediaDevices.getUserMedia({ audio: true }); this.onError('Kameran kunde inte aktiveras. Samtalet fortsätter med ljud.'); return audio; }
				catch { throw new Error('Mikrofonåtkomst nekades eller saknas. Kontrollera webbläsarens behörigheter.'); }
			}
			throw new Error('Mikrofonåtkomst nekades eller saknas. Kontrollera webbläsarens behörigheter.');
		}
	}

	async enter(callId, preacquiredStream = null) {
		const { data: call, error } = await this.supabase.from('call_sessions').select('id,created_by,room_id,media_mode,status,created_at').eq('id', callId).single();
		if (error || !call) { preacquiredStream?.getTracks().forEach(track => track.stop()); throw error || new Error('Samtalet kunde inte öppnas.'); }
		if (call.status !== 'active') { preacquiredStream?.getTracks().forEach(track => track.stop()); throw new Error('Samtalet har redan avslutats.'); }
		this.callId = callId;
		this.session = call;
		this.localStream = preacquiredStream;
		try {
			await this.subscribeCall();
			if (!this.localStream) this.localStream = await this.acquireMedia(call.media_mode);
			this.renderCall();
			await this.refreshParticipants();
		} catch (error) {
			await this.supabase.rpc('leave_call', { target_call: callId });
			await this.leaveRemote();
			throw error;
		}
	}

	renderCall() {
		document.querySelector('#active-call-panel')?.remove();
		const panel = document.createElement('section');
		panel.id = 'active-call-panel';
		panel.className = 'active-call-panel';
		panel.setAttribute('aria-label', 'Aktivt samtal');
		const initialStatus = this.session.created_by === this.user.id ? 'Ringer…' : 'Ansluter…';
		panel.classList.add('call-fullscreen');
		panel.innerHTML = `<header><div><small>${this.session.room_id ? 'GRUPPSAMTAL' : 'SAMTAL'}</small><strong>${this.session.media_mode === 'video' ? 'Videosamtal' : 'Röstsamtal'} · ${initialStatus}</strong></div><button type="button" class="icon-button call-expand-button" aria-label="Minimera samtalet" title="Minimera samtalet" data-call-control="minimize">⌄</button></header><div class="call-video-grid" id="call-video-grid"></div><div class="call-participant-list" id="call-participant-list"></div><footer><button type="button" class="secondary-button" data-call-control="mute" aria-pressed="false">Stäng av mikrofon</button><button type="button" class="secondary-button" data-call-control="camera" aria-pressed="${Boolean(this.localStream?.getVideoTracks().some(track => track.enabled))}">${this.localStream?.getVideoTracks().length ? 'Stäng av kamera' : 'Slå på kamera'}</button><button type="button" class="secondary-button" data-call-control="screen" aria-pressed="false">Dela skärm</button><button type="button" class="danger-button" data-call-control="hangup">Lägg på</button></footer><p class="call-connection-note">Anslutningen använder WebRTC. Vissa nätverk behöver en konfigurerad TURN-tjänst.</p>`;
		document.body.append(panel);
		const local = document.createElement('video');
		local.autoplay = true; local.playsInline = true; local.muted = true; local.className = 'call-video local'; local.dataset.peerVideo = this.user.id;
		local.srcObject = this.localStream;
		panel.querySelector('#call-video-grid').append(local);
		if (!this.localStream.getVideoTracks().length) local.classList.add('audio-only');
	}

	async subscribeCall() {
		this.participantChannel = this.supabase.channel(`call-participants:${this.callId}`)
			.on('postgres_changes', { event: '*', schema: 'public', table: 'call_participants', filter: `call_id=eq.${this.callId}` }, () => this.refreshParticipants().catch(error => this.fail(error)));
		this.signalChannel = this.supabase.channel(`call-signals:${this.callId}`)
			.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `call_id=eq.${this.callId}` }, payload => this.receiveSignal(payload.new).catch(error => this.fail(error)));
		const ready = channel => new Promise(resolve => channel.subscribe(status => {
			if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') resolve(status);
		}));
		const statuses = await Promise.all([ready(this.participantChannel), ready(this.signalChannel)]);
		if (statuses.some(status => status !== 'SUBSCRIBED')) throw new Error('Supabase Realtime kunde inte ansluta till samtalssignaleringen.');
	}

	async refreshParticipants() {
		if (!this.callId) return;
		const { data: rows, error } = await this.supabase.from('call_participants').select('user_id,status').eq('call_id', this.callId);
		if (error) throw error;
		const activeIds = (rows || []).filter(row => row.status === 'accepted').map(row => row.user_id);
		const newIds = activeIds.filter(id => id !== this.user.id && !this.peers.has(id));
		const oldIds = [...this.peers.keys()].filter(id => !activeIds.includes(id));
		oldIds.forEach(id => { this.peers.get(id)?.close(); this.peers.delete(id); this.pendingCandidates.delete(id); });
		if (newIds.length) {
			const { data: people } = await this.supabase.from('profiles').select('id,username,display_name').in('id', newIds);
			(people || []).forEach(person => this.names.set(person.id, person.display_name || person.username));
		}
		this.renderParticipants(activeIds);
		for (const peerId of newIds) await this.connectPeer(peerId);
		if (!activeIds.some(id => id !== this.user.id) && this.peers.size === 0) this.setStatus(this.session.room_id ? 'Väntar på deltagare…' : this.session.created_by === this.user.id ? 'Ringer…' : 'Väntar på den andra personen…');
	}

	renderParticipants(activeIds) {
		const list = document.querySelector('#call-participant-list');
		if (list) list.textContent = activeIds.map(id => this.names.get(id) || (id === this.user.id ? this.profile.username : 'Ansluter…')).join(' · ');
		const grid = document.querySelector('#call-video-grid');
		if (!grid) return;
		for (const peerId of activeIds) {
			if (peerId === this.user.id || grid.querySelector(`[data-peer-video="${CSS.escape(peerId)}"]`)) continue;
			const video = document.createElement('video');
			video.autoplay = true; video.playsInline = true; video.className = 'call-video'; video.dataset.peerVideo = peerId; video.setAttribute('aria-label', `${this.names.get(peerId) || 'Deltagare'}s video`);
			const label = document.createElement('span'); label.className = 'call-video-label'; label.textContent = this.names.get(peerId) || 'Deltagare';
			const tile = document.createElement('div'); tile.className = 'call-video-tile audio-only'; tile.append(video, label); grid.append(tile);
		}
		for (const tile of grid.querySelectorAll('[data-peer-video]')) if (!activeIds.includes(tile.dataset.peerVideo)) tile.closest('.call-video-tile')?.remove();
	}

	async connectPeer(peerId) {
		if (this.peers.has(peerId) || !this.callId) return;
		const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
		this.peers.set(peerId, pc);
		pc.polite = this.user.id.localeCompare(peerId) < 0;
		pc.makingOffer = false;
		pc.ignoreOffer = false;
		this.localStream?.getTracks().forEach(track => pc.addTrack(track, this.localStream));
		pc.onnegotiationneeded = async () => {
			try {
				pc.makingOffer = true;
				await pc.setLocalDescription();
				await this.sendSignal(peerId, pc.localDescription.type, { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
			} catch (error) { this.fail(error); }
			finally { pc.makingOffer = false; }
		};
		pc.onicecandidate = event => { if (event.candidate) this.sendSignal(peerId, 'ice-candidate', event.candidate.toJSON()).catch(error => this.fail(error)); };
		pc.ontrack = event => {
			const video = document.querySelector(`[data-peer-video="${CSS.escape(peerId)}"]`);
			if (!video) return;
			video.srcObject = event.streams[0] || new MediaStream([event.track]);
			const tile = video.closest('.call-video-tile');
			if (video.srcObject.getVideoTracks().length) tile?.classList.remove('audio-only');
		};
		pc.onconnectionstatechange = () => {
			if (pc.connectionState === 'connected') this.setStatus('Ansluten');
			if (pc.connectionState === 'failed') this.setStatus('Anslutningen misslyckades. Nätverket kan kräva TURN.');
		};
	}

	async receiveSignal(signal) {
		if (!this.callId || signal.sender_id === this.user.id || (signal.recipient_id && signal.recipient_id !== this.user.id)) return;
		const peerId = signal.sender_id;
		if (!this.peers.has(peerId)) await this.connectPeer(peerId);
		const pc = this.peers.get(peerId);
		if (signal.signal_type === 'offer') {
			const offerCollision = pc.makingOffer || pc.signalingState !== 'stable';
			pc.ignoreOffer = !pc.polite && offerCollision;
			if (pc.ignoreOffer) return;
			await pc.setRemoteDescription(signal.payload);
			const answer = await pc.createAnswer();
			await pc.setLocalDescription(answer);
			await this.sendSignal(peerId, 'answer', { type: answer.type, sdp: answer.sdp });
			for (const candidate of this.pendingCandidates.get(peerId) || []) await pc.addIceCandidate(candidate);
			this.pendingCandidates.delete(peerId);
		} else if (signal.signal_type === 'answer' && pc.signalingState === 'have-local-offer') {
			await pc.setRemoteDescription(signal.payload);
			for (const candidate of this.pendingCandidates.get(peerId) || []) await pc.addIceCandidate(candidate);
			this.pendingCandidates.delete(peerId);
		} else if (signal.signal_type === 'ice-candidate') {
			if (pc.ignoreOffer) return;
			if (pc.remoteDescription) await pc.addIceCandidate(signal.payload);
			else this.pendingCandidates.set(peerId, [...(this.pendingCandidates.get(peerId) || []), signal.payload]);
		}
	}

	async sendSignal(recipient, kind, payload) {
		const { error } = await this.supabase.rpc('send_call_signal', { target_call: this.callId, target_user: recipient, kind, data: payload });
		if (error) throw error;
	}

	async control(action) {
		if (action === 'hangup') return this.hangup();
		if (action === 'minimize') {
			const panel = document.querySelector('#active-call-panel');
			if (!panel) return;
			const minimized = panel.classList.toggle('minimized');
			panel.classList.toggle('call-fullscreen', !minimized);
			const button = panel.querySelector('[data-call-control="minimize"]');
			button?.setAttribute('aria-label', minimized ? 'Visa samtalet i helskärm' : 'Minimera samtalet');
			button?.setAttribute('title', minimized ? 'Visa samtalet i helskärm' : 'Minimera samtalet');
			button.textContent = minimized ? '□' : '⌄';
			return;
		}
		if (action === 'mute') {
			const track = this.localStream?.getAudioTracks()[0];
			if (!track) return this.fail(new Error('Mikrofon saknas.'));
			track.enabled = !track.enabled;
			document.querySelector('[data-call-control="mute"]').textContent = track.enabled ? 'Stäng av mikrofon' : 'Slå på mikrofon';
			document.querySelector('[data-call-control="mute"]')?.setAttribute('aria-pressed', String(!track.enabled));
			return;
		}
		if (action === 'camera') return this.toggleCamera();
		if (action === 'screen') return this.toggleScreen();
	}

	async toggleCamera() {
		let track = this.localStream?.getVideoTracks()[0];
		if (!track) {
			const stream = await navigator.mediaDevices.getUserMedia({ video: true });
			if (!this.callId || !this.localStream) { stream.getTracks().forEach(item => item.stop()); return; }
			track = stream.getVideoTracks()[0];
			this.localStream.addTrack(track);
			for (const pc of this.peers.values()) {
				pc.addTrack(track, this.localStream);
			}
			document.querySelector('[data-peer-video="' + this.user.id + '"]')?.classList.remove('audio-only');
			document.querySelector('[data-call-control="camera"]')?.setAttribute('aria-pressed', 'false');
			document.querySelector('[data-call-control="camera"]').textContent = 'Stäng av kamera';
			return;
		}
		track.enabled = !track.enabled;
		document.querySelector('[data-call-control="camera"]').textContent = track.enabled ? 'Stäng av kamera' : 'Slå på kamera';
		document.querySelector('[data-call-control="camera"]')?.setAttribute('aria-pressed', String(track.enabled));
	}

	async toggleScreen() {
		if (this.screenStream) {
			return this.stopScreen();
		}
		this.screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
		if (!this.callId || !this.localStream) { this.screenStream.getTracks().forEach(track => track.stop()); this.screenStream = null; return; }
		const screenTrack = this.screenStream.getVideoTracks()[0];
		const cameraTrack = this.localStream.getVideoTracks()[0];
		this.cameraEnabledBeforeShare = cameraTrack?.enabled ?? null;
		if (cameraTrack) cameraTrack.enabled = false;
		for (const pc of this.peers.values()) {
			const sender = pc.getSenders().find(item => item.track?.kind === 'video');
			if (sender) await sender.replaceTrack(screenTrack);
			else pc.addTrack(screenTrack, this.screenStream);
		}
		document.querySelector('[data-call-control="screen"]').textContent = 'Sluta dela skärmen';
		document.querySelector('[data-call-control="screen"]')?.setAttribute('aria-pressed', 'true');
		screenTrack.addEventListener('ended', () => this.stopScreen().catch(error => this.fail(error)), { once: true });
		const localVideo = document.querySelector(`[data-peer-video="${CSS.escape(this.user.id)}"]`);
		if (localVideo) { localVideo.srcObject = this.screenStream; localVideo.classList.remove('audio-only'); }
	}

	async stopScreen() {
		const screenTrack = this.screenStream?.getVideoTracks()[0];
		if (!screenTrack) return;
		const cameraTrack = this.localStream.getVideoTracks()[0];
		for (const pc of this.peers.values()) {
			const sender = pc.getSenders().find(item => item.track === screenTrack);
			if (sender) await sender.replaceTrack(cameraTrack || null);
		}
		this.screenStream.getTracks().forEach(track => track.stop());
		this.screenStream = null;
		if (cameraTrack && this.cameraEnabledBeforeShare !== null) cameraTrack.enabled = this.cameraEnabledBeforeShare;
		this.cameraEnabledBeforeShare = null;
		document.querySelector('[data-call-control="screen"]').textContent = 'Dela skärm';
		document.querySelector('[data-call-control="screen"]')?.setAttribute('aria-pressed', 'false');
		const localVideo = document.querySelector(`[data-peer-video="${CSS.escape(this.user.id)}"]`);
		if (localVideo) {
			localVideo.srcObject = this.localStream;
			localVideo.classList.toggle('audio-only', !cameraTrack);
		}
	}

	async hangup() {
		const callId = this.callId;
		if (!callId) return;
		await this.leaveRemote();
		const { error } = await this.supabase.rpc('leave_call', { target_call: callId });
		if (error) this.fail(error);
	}

	async leaveRemote() {
		if (this.participantChannel) await this.supabase.removeChannel(this.participantChannel);
		if (this.signalChannel) await this.supabase.removeChannel(this.signalChannel);
		this.participantChannel = null; this.signalChannel = null;
		this.peers.forEach(pc => pc.close()); this.peers.clear();
		this.screenStream?.getTracks().forEach(track => track.stop()); this.screenStream = null;
		this.localStream?.getTracks().forEach(track => track.stop()); this.localStream = null;
		document.querySelector('#active-call-panel')?.remove();
		this.callId = null; this.session = null; this.pendingCandidates.clear();
	}

	setStatus(text) {
		const label = document.querySelector('#active-call-panel header strong');
		if (label) label.textContent = text;
	}

	fail(error) {
		this.onError(error?.message || String(error));
	}

	async stop() {
		document.removeEventListener('click', this.handleClick);
		if (this.callId) await this.hangup();
		if (this.inviteChannel) await this.supabase.removeChannel(this.inviteChannel);
		document.querySelectorAll('.call-invite-card').forEach(card => card.remove());
	}
}
