const icons = {
	home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
	compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z"/>',
	hash: '<path d="M4 9h16M3 15h16M10 3 8 21m8-18-2 18"/>',
	message: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
	users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm10 10v-2a4 4 0 0 0-3-3.9m-1-12a4 4 0 0 1 0 7.8"/>',
	user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/>',
	settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2z"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
	bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 13h4"/>',
	more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
	send: '<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
	reply: '<path d="M9 10 4 15l5 5M4 15h9a7 7 0 0 0 7-7V4"/>',
};

document.querySelectorAll('[data-icon]').forEach((element) => {
	const name = element.dataset.icon;
	if (icons[name]) element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
});

const BADGES = [
	{ id: 'first', name: 'Första hejet', desc: 'Skickade ditt första meddelande', icon: '👋', threshold: (p) => p.messageCount >= 1 },
	{ id: 'chatter', name: 'Pratkvarn', desc: 'Skickade 10 meddelanden', icon: '💬', threshold: (p) => p.messageCount >= 10 },
	{ id: 'social', name: 'Social fjäril', desc: 'Fick 5 reaktioner', icon: '🦋', threshold: (p) => p.reactionsReceived >= 5 },
	{ id: 'level5', name: 'Nivå 5', desc: 'Nådde nivå 5', icon: '⭐', threshold: (p) => p.level >= 5 },
	{ id: 'mention', name: 'Omtalad', desc: 'Blev @nämnd', icon: '📣', threshold: (p) => p.mentionsReceived >= 1 },
];

let msgCounter = 0;
const newMsg = (name, time, text, replyTo = null) => ({ id: `m${++msgCounter}`, name, time, text, reactions: {}, replyTo });

const rooms = [
	{ id: 'general', name: 'Allmänt', category: 'Allmänt', icon: '☼', color: '', description: 'En skön plats för allt mellan himmel och jord.', members: 128, preview: 'Vad har ni för planer i helgen?', messages: [newMsg('Maja', '10:42', 'God morgon gänget! Någon som har tips på en bra podd?'), newMsg('Noah', '10:46', 'Testa Vardagsfilosofiska rummet, riktigt fina samtal där.'), newMsg('Lina', '10:51', 'Tack för tipset! Lägger till den på listan ✨')] },
	{ id: 'games', name: 'Spelhörnan', category: 'Spel', icon: '◇', color: 'blue', description: 'Snacka spel, hitta lagkamrater och dela tips.', members: 86, preview: 'Någon som spelar ikväll?', messages: [newMsg('Elliot', '09:18', 'Har precis börjat på det nya äventyret. Miljöerna är otroliga.'), newMsg('Sam', '09:24', 'Säg till när du kommit till skogen, soundtracket där är magiskt.')] },
	{ id: 'tech', name: 'Teknik & prylar', category: 'Teknik', icon: '⌘', color: 'green', description: 'Nyfiken på teknik? Här hamnar alla frågor.', members: 54, preview: 'Är det värt att uppgradera?', messages: [newMsg('Kim', '08:05', 'Bytte tangentbord i helgen och hela skrivbordet känns nytt.'), newMsg('Vera', '08:12', 'Vilket blev det? Har sneglat på ett mekaniskt länge.')] },
	{ id: 'school', name: 'Pluggpaus', category: 'Skola', icon: '▤', color: 'yellow', description: 'Plugga tillsammans eller ta en välförtjänt paus.', members: 42, preview: 'Pomodoro nummer tre, nu kör vi!', messages: [newMsg('Amina', '11:02', 'Pomodoro nummer tre, nu kör vi! 📚')] },
	{ id: 'movies', name: 'Film & serier', category: 'Film och serier', icon: '▻', color: 'coral', description: 'Tipsa om nästa serie eller diskutera gårdagens avsnitt.', members: 67, preview: 'Sett finalen än?', messages: [newMsg('Theo', '10:15', 'Sett finalen än? Behöver prata om slutet.')] },
	{ id: 'creative', name: 'Kreativa hörnan', category: 'Övrigt', icon: '✳', color: 'blue', description: 'Dela det du skapar och hitta ny inspiration.', members: 31, preview: 'Postade en skiss i morse.', messages: [newMsg('Liv', '09:37', 'Postade en skiss i morse, tar gärna emot lite feedback.')] },
];

const people = [
	{ name: 'Maja Lind', initials: 'ML', color: 'avatar-maja', status: 'I Allmänt', online: true },
	{ name: 'Noah Berg', initials: 'NB', color: 'avatar-noah', status: 'Spelar just nu', online: true },
	{ name: 'Lina Ek', initials: 'LE', color: 'avatar-lina', status: 'Sågs nyss', online: false },
	{ name: 'Sam Nilsson', initials: 'SN', color: 'avatar-sam', status: 'I Teknik & prylar', online: true },
	{ name: 'Amina Yusuf', initials: 'AY', color: 'avatar-amina', status: 'Sågs för 20 min sedan', online: false },
	{ name: 'Elliot Holm', initials: 'EH', color: 'avatar-elliot', status: 'I Spelhörnan', online: true },
];

const viewTitles = { home: 'Hem', discover: 'Upptäck', rooms: 'Chattrum', messages: 'Direktmeddelanden', friends: 'Vänner', profile: 'Min profil', settings: 'Inställningar' };
const content = document.querySelector('#app-content');
let currentView = 'home';
let activeRoomId = 'general';
let activeDm = 'Maja Lind';
let activeCategory = 'Alla';
let searchTerm = '';
let joinedRooms = new Set(['general', 'games']);
const profile = JSON.parse(localStorage.getItem('chatter-profile') || 'null') || { name: 'Alex Andersson', bio: 'Här för fina samtal och nya perspektiv.', handle: '@alex', xp: 0, messageCount: 0, reactionsReceived: 0, mentionsReceived: 0, badges: [] };
let theme = localStorage.getItem('chatter-theme') || 'auto';
let replyTarget = null; // message id being replied to
let mentionQuery = null; // for autocomplete

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const initials = (name) => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const avatar = (name, extra = '') => `<span class="avatar ${extra}" aria-hidden="true">${escapeHTML(initials(name))}</span>`;
const roomArt = (room) => `<span class="room-art ${room.color}" aria-hidden="true">${room.icon}</span>`;
const setTheme = (nextTheme) => {
	theme = nextTheme;
	document.documentElement.dataset.theme = theme;
	localStorage.setItem('chatter-theme', theme);
};
const level = (p) => Math.floor((p.xp || 0) / 100) + 1;
const xpToNext = (p) => 100 - ((p.xp || 0) % 100);

function saveProfile() { localStorage.setItem('chatter-profile', JSON.stringify(profile)); }

function showToast(message) {
	const region = document.querySelector('#toast-region');
	const toast = document.createElement('div');
	toast.className = 'toast';
	toast.textContent = message;
	region.append(toast);
	window.setTimeout(() => toast.remove(), 3000);
}

function awardXP(amount, reason) {
	const before = level(profile);
	profile.xp = (profile.xp || 0) + amount;
	const after = level(profile);
	saveProfile();
	if (after > before) showToast(`🎉 Nivå ${after}! Du gick upp en nivå.`);
	checkBadges();
	updateLevelBadge();
}

function checkBadges() {
	profile.level = level(profile);
	let changed = false;
	for (const b of BADGES) {
		if (!profile.badges.includes(b.id) && b.threshold(profile)) {
			profile.badges.push(b.id);
			changed = true;
			showToast(`${b.icon} Badge upplåst: ${b.name}!`);
		}
	}
	if (changed) saveProfile();
}

function updateLevelBadge() {
	document.querySelectorAll('[data-level-badge]').forEach((el) => { el.textContent = `Nivå ${level(profile)}`; });
}

setTheme(theme);
document.querySelectorAll('[data-profile-name]').forEach((element) => { element.textContent = profile.name; });
document.querySelectorAll('.avatar-you').forEach((element) => { element.textContent = initials(profile.name); });
updateLevelBadge();

function roomCard(room, discover = false) {
	const joined = joinedRooms.has(room.id);
	return `<article class="room-card" data-searchable="${escapeHTML(`${room.name} ${room.category} ${room.description}`.toLowerCase())}">
		${roomArt(room)}<h3>${escapeHTML(room.name)}</h3><p>${escapeHTML(room.description)}</p>
		<div class="room-meta"><span>${room.members} online nu</span><span class="member-stack"><i class="mini-avatar">M</i><i class="mini-avatar">N</i><i class="mini-avatar">L</i></span></div>
		${discover ? `<button class="${joined ? 'secondary-button' : 'primary-button'}" type="button" data-join-room="${room.id}">${joined ? 'Öppna rum' : 'Gå med i rummet'}</button>` : ''}
	</article>`;
}

function renderHome() {
	return `<div class="hero-panel"><div class="hero-copy"><span class="eyebrow">EN PLATS ATT VARA SIG SJÄLV</span><h1>Hej ${escapeHTML(profile.name.split(' ')[0])}, kul att du är här.</h1><p>Hitta människor som gillar samma saker som du. Bra samtal börjar ofta med ett enkelt hej.</p><button class="primary-button" type="button" data-view="discover"><span class="button-icon">＋</span> Hitta ett rum</button></div><div class="hero-visual" aria-hidden="true"><span class="orbit"></span><span class="orbit-inner"></span><span class="hero-orb">c</span><span class="hero-spark one">✳</span><span class="hero-spark two">✦</span></div></div>
		<section class="section"><div class="section-heading"><div><h2>Rum att landa i</h2><p>Små och stora samtal, alltid på dina villkor.</p></div><button class="section-link" type="button" data-view="discover">Utforska alla <span>→</span></button></div><div class="room-grid">${rooms.slice(0, 3).map((room) => roomCard(room)).join('')}</div></section>
		<section class="section"><div class="section-heading"><div><h2>Det händer hos dina vänner</h2><p>Lite liv från människorna du följer.</p></div><button class="section-link" type="button" data-view="friends">Visa vänner <span>→</span></button></div><div class="activity-layout"><div class="activity-panel"><div class="activity-item">${avatar('Maja Lind', 'avatar-maja')}<div class="activity-text"><strong>Maja</strong> startade en fin tråd i <strong>#allmänt</strong><small>12 minuter sedan · “Vad gör en riktigt bra dag?”</small></div></div><div class="activity-item">${avatar('Noah Berg', 'avatar-noah')}<div class="activity-text"><strong>Noah</strong> gick med i <strong>#spelhörnan</strong><small>34 minuter sedan · Kanske hittar du honom där?</small></div></div><div class="activity-item">${avatar('Lina Ek', 'avatar-lina')}<div class="activity-text"><strong>Lina</strong> och <strong>4 andra</strong> är aktiva just nu<small>Hoppa in och säg hej.</small></div></div></div><aside class="side-panel"><h3>Online just nu <span class="online-dot"></span></h3>${people.filter((person) => person.online).slice(0, 3).map((person) => `<div class="friend-row">${avatar(person.name, person.color)}<span class="friend-info"><strong>${escapeHTML(person.name)}</strong><small>${escapeHTML(person.status)}</small></span><i class="friend-status"></i></div>`).join('')}</aside></div></section>`;
}

function renderDiscover() {
	const categories = ['Alla', 'Allmänt', 'Spel', 'Teknik', 'Skola', 'Film och serier', 'Övrigt'];
	const filtered = rooms.filter((room) => (activeCategory === 'Alla' || room.category === activeCategory) && `${room.name} ${room.description}`.toLowerCase().includes(searchTerm));
	return `<div class="page-heading"><div><span class="eyebrow">HITTA DITT FOLK</span><h1>Upptäck rum</h1><p class="subheading">Välj ett samtal som känns som ditt.</p></div></div><div class="filter-row">${categories.map((category) => `<button class="filter-chip ${activeCategory === category ? 'active' : ''}" type="button" data-category="${escapeHTML(category)}">${escapeHTML(category)}</button>`).join('')}</div><div class="discover-grid">${filtered.length ? filtered.map((room) => roomCard(room, true)).join('') : '<div class="empty-state">Inga rum matchar din sökning ännu.</div>'}</div>`;
}

function highlightMentions(text) {
	return escapeHTML(text).replace(/@([A-Za-zÅÄÖåäö][\wÅÄÖåäö]*)/g, (m, name) => {
		const person = people.find((p) => p.name.toLowerCase().startsWith(name.toLowerCase())) || (profile.name.toLowerCase().startsWith(name.toLowerCase()) ? { name: profile.name } : null);
		if (person) return `<span class="mention">@${escapeHTML(person.name.split(' ')[0])}</span>`;
		return m;
	});
}

function renderMessage(msg, room) {
	const parent = msg.replyTo ? room.messages.find((m) => m.id === msg.replyTo) : null;
	const reactions = Object.entries(msg.reactions || {}).map(([emoji, names]) => `<button class="reaction-chip ${names.includes(profile.name) ? 'mine' : ''}" type="button" data-react="${msg.id}" data-emoji="${emoji}">${emoji} <span>${names.length}</span></button>`).join('');
	return `<article class="chat-message ${msg.replyTo ? 'is-reply' : ''}" data-msg="${msg.id}">
		${avatar(msg.name)}
		<div class="message-content">
			<div class="message-meta"><strong>${escapeHTML(msg.name)}</strong><small>Idag ${escapeHTML(msg.time)}</small></div>
			${parent ? `<div class="reply-quote"><span class="reply-arrow">↪</span> <strong>${escapeHTML(parent.name)}</strong>: ${escapeHTML(parent.text.slice(0, 60))}${parent.text.length > 60 ? '…' : ''}</div>` : ''}
			<p>${highlightMentions(msg.text)}</p>
			<div class="message-actions">
				<button class="msg-action" type="button" data-reply="${msg.id}" title="Svara"><span data-icon="reply"></span> Svara</button>
				<button class="msg-action" type="button" data-react-open="${msg.id}" title="Reagera">😊 Reagera</button>
			</div>
			${reactions ? `<div class="reactions">${reactions}</div>` : ''}
		</div>
	</article>`;
}

function renderRoomMessages(room) {
	return room.messages.map((m) => renderMessage(m, room)).join('');
}

function renderRooms() {
	const room = rooms.find((item) => item.id === activeRoomId) || rooms[0];
	const replyPreview = replyTarget ? room.messages.find((m) => m.id === replyTarget) : null;
	return `<div class="page-heading"><div><span class="eyebrow">SAMTAL I REALTID</span><h1>Chattrum</h1><p class="subheading">Säg hej i ett öppet rum.</p></div><button class="secondary-button" type="button" data-view="discover">＋ Hitta fler rum</button></div><div class="chat-layout"><aside class="chat-list"><h3>Dina rum</h3>${rooms.filter((item) => joinedRooms.has(item.id)).map((item) => `<button class="chat-list-item ${item.id === room.id ? 'active' : ''}" type="button" data-room="${item.id}">${roomArt(item)}<span><strong>${escapeHTML(item.name)}</strong><small>${escapeHTML(item.preview)}</small></span></button>`).join('')}</aside><section class="chat-room"><header class="chat-room-header"><div class="chat-room-title">${roomArt(room)}<span><strong># ${escapeHTML(room.name.toLowerCase())}</strong><small>${room.members} personer här just nu</small></span></div><button class="icon-button" type="button" aria-label="Fler alternativ" data-toast="Fler rumsinställningar kommer senare."><span data-icon="more"></span></button></header><div class="chat-stream" id="chat-stream">${renderRoomMessages(room)}</div>
		${replyPreview ? `<div class="reply-bar"><span class="reply-arrow">↪</span> Svarar på <strong>${escapeHTML(replyPreview.name)}</strong>: ${escapeHTML(replyPreview.text.slice(0, 50))}${replyPreview.text.length > 50 ? '…' : ''}<button type="button" class="reply-cancel" data-cancel-reply>✕</button></div>` : ''}
		<div class="mention-popover" id="mention-popover" hidden></div>
		<form class="chat-composer" data-message-form="room"><textarea name="message" placeholder="Skriv ett meddelande till #${escapeHTML(room.name.toLowerCase())}" aria-label="Skriv ett meddelande" required maxlength="500" rows="1"></textarea><button class="send-button" type="submit" aria-label="Skicka meddelande"><span data-icon="send"></span></button></form></section></div>`;
}

function renderMessages() {
	const dmPeople = people.slice(0, 4);
	return `<div class="page-heading"><div><span class="eyebrow">EN TILL EN</span><h1>Meddelanden</h1><p class="subheading">Privata samtal med dina vänner.</p></div><button class="primary-button" type="button" data-toast="Välj en vän från din vänlista för att starta ett samtal.">＋ Nytt meddelande</button></div><div class="chat-layout dm-layout"><aside class="chat-list"><h3>Senaste</h3>${dmPeople.map((person, index) => `<button class="chat-list-item dm-list-item ${activeDm === person.name ? 'active' : ''}" type="button" data-dm="${escapeHTML(person.name)}">${avatar(person.name, person.color)}<span><strong>${escapeHTML(person.name)}</strong><small>${index === 0 ? 'Tack för tipset! ✨' : person.online ? 'Aktiv nu' : 'Vi hörs snart!'}</small></span>${index < 2 ? '<i class="unread"></i>' : ''}</button>`).join('')}</aside><section class="chat-room"><header class="chat-room-header"><div class="chat-room-title">${avatar(activeDm, people.find((person) => person.name === activeDm)?.color || '')}<span><strong>${escapeHTML(activeDm)}</strong><small><span class="online-dot"></span> ${people.find((person) => person.name === activeDm)?.online ? 'Online nu' : 'Sågs nyligen'}</small></span></div><button class="icon-button" type="button" aria-label="Fler alternativ" data-toast="Blockering och rapportering kopplas in med kontosystemet."><span data-icon="more"></span></button></header><div class="chat-stream" id="chat-stream"><article class="chat-message">${avatar(activeDm)}<div class="message-content"><div class="message-meta"><strong>${escapeHTML(activeDm.split(' ')[0])}</strong><small>Idag 10:46</small></div><p>Hej! Vad kul att vi hittade varandra här. Vad har du haft för dig idag?</p></div></article></div><form class="chat-composer" data-message-form="dm"><textarea name="message" placeholder="Skriv ett privat meddelande..." aria-label="Skriv ett privat meddelande" required maxlength="500" rows="1"></textarea><button class="send-button" type="submit" aria-label="Skicka meddelande"><span data-icon="send"></span></button></form></section></div>`;
}

function renderFriends() {
	const filtered = people.filter((person) => `${person.name} ${person.status}`.toLowerCase().includes(searchTerm));
	return `<div class="page-heading"><div><span class="eyebrow">DITT NÄTVERK</span><h1>Vänner</h1><p class="subheading">Dina människor, oavsett var de hänger.</p></div><button class="secondary-button" type="button" data-toast="Vänförfrågningar blir tillgängliga när konton är aktiverade.">Vänförfrågningar <span class="button-icon">⌄</span></button></div><div class="filter-row"><button class="filter-chip active" type="button" data-friend-filter="all">Alla · ${people.length}</button><button class="filter-chip" type="button" data-friend-filter="online">Online · ${people.filter((person) => person.online).length}</button></div><div class="friends-grid">${filtered.length ? filtered.map((person) => `<article class="person-card">${avatar(person.name, person.color)}<span class="friend-info"><strong>${escapeHTML(person.name)}</strong><small>${escapeHTML(person.status)}</small></span>${person.online ? '<i class="friend-status"></i>' : ''}<button class="secondary-button" type="button" data-dm="${escapeHTML(person.name)}">Meddela</button></article>`).join('') : '<div class="empty-state">Ingen matchade din sökning.</div>'}</div>`;
}

function renderProfile() {
	const badgesHtml = (profile.badges || []).map((id) => {
		const b = BADGES.find((x) => x.id === id);
		return b ? `<span class="badge" title="${escapeHTML(b.desc)}">${b.icon} ${escapeHTML(b.name)}</span>` : '';
	}).join('') || '<span class="muted-badge">Inga badges än — skicka meddelanden!</span>';
	return `<div class="page-heading"><div><span class="eyebrow">DIN PERSONLIGA YTA</span><h1>Min profil</h1><p class="subheading">Berätta lite om vem du är.</p></div></div>
		<div class="profile-layout">
			<section class="profile-panel">
				<div class="profile-cover"></div>
				<span class="avatar avatar-you profile-avatar-large">${escapeHTML(initials(profile.name))}</span>
				<form id="profile-form">
					<div class="form-field"><label for="profile-name">Visningsnamn</label><input id="profile-name" name="name" value="${escapeHTML(profile.name)}" maxlength="32" required /><small class="form-hint">Det här namnet visas för andra på CHATTER.</small></div>
					<div class="form-field"><label for="profile-handle">Användarnamn</label><input id="profile-handle" name="handle" value="${escapeHTML(profile.handle)}" maxlength="24" required /></div>
					<div class="form-field"><label for="profile-bio">Om mig</label><textarea id="profile-bio" name="bio" maxlength="160">${escapeHTML(profile.bio)}</textarea><small class="form-hint">Högst 160 tecken.</small></div>
					<button class="primary-button" type="submit">Spara profil</button>
				</form>
			</section>
			<aside class="profile-panel">
				<h3>Din profil</h3>
				<p class="subheading profile-intro">Så här hittar andra dig.</p>
				<div class="profile-facts">
					<div class="profile-fact"><span>Användarnamn</span><strong>${escapeHTML(profile.handle)}</strong></div>
					<div class="profile-fact"><span>Nivå</span><strong>${level(profile)} (${profile.xp || 0} XP, ${xpToNext(profile)} till nästa)</strong></div>
					<div class="profile-fact"><span>Meddelanden</span><strong>${profile.messageCount || 0}</strong></div>
					<div class="profile-fact"><span>Reaktioner mottagna</span><strong>${profile.reactionsReceived || 0}</strong></div>
					<div class="profile-fact"><span>Status</span><strong><span class="online-dot"></span> Online</strong></div>
				</div>
				<h3 style="margin-top:16px">Badges</h3>
				<div class="badges">${badgesHtml}</div>
			</aside>
		</div>`;
}

function renderSettings() {
	return `<div class="page-heading"><div><span class="eyebrow">CHATTER, DINA VAL</span><h1>Inställningar</h1><p class="subheading">Gör CHATTER lite mer till ditt.</p></div></div>
		<div class="settings-layout">
			<nav class="settings-nav" aria-label="Inställningskategorier"><button class="active" type="button">Utseende</button><button type="button" data-toast="Fler inställningar läggs till när konton är aktiverade.">Konto</button><button type="button" data-toast="Fler inställningar läggs till när konton är aktiverade.">Aviseringar</button><button type="button" data-toast="Fler inställningar läggs till när konton är aktiverade.">Integritet</button></nav>
			<section class="settings-panel">
				<h2>Utseende</h2><p>Välj ett färgtema eller följ systeminställningen på din enhet.</p>
				<div class="setting-row"><div><strong>Färgtema</strong><small>Ditt val sparas automatiskt.</small></div><div class="theme-options" role="group" aria-label="Välj färgtema"><button class="theme-option ${theme === 'dark' ? 'active' : ''}" type="button" data-theme-option="dark">Dark Mode</button><button class="theme-option ${theme === 'light' ? 'active' : ''}" type="button" data-theme-option="light">Light Mode</button><button class="theme-option ${theme === 'auto' ? 'active' : ''}" type="button" data-theme-option="auto">System</button></div></div>
				<div class="setting-row"><div><strong>Onlinestatus</strong><small>Vänner kan se när du är aktiv.</small></div><button class="secondary-button" type="button" data-toast="Din status är synlig i denna demo.">Synlig</button></div>
				<div class="privacy-note"><strong>Om dina meddelanden</strong><br>CHATTER är inte end-to-end-krypterat. I en framtida tjänst kan behöriga administratörer granska meddelanden för moderering. Använd inte den här prototypen för känslig information.</div>
			</section>
		</div>`;
}

function render() {
	document.querySelector('#page-title').textContent = viewTitles[currentView] || 'Hem';
	document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.view === currentView));
	const renderers = { home: renderHome, discover: renderDiscover, rooms: renderRooms, messages: renderMessages, friends: renderFriends, profile: renderProfile, settings: renderSettings };
	content.innerHTML = renderers[currentView]();
	content.querySelectorAll('[data-icon]').forEach((element) => { const name = element.dataset.icon; if (icons[name]) element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`; });
}

// ---- Events ----
document.addEventListener('click', (event) => {
	const button = event.target.closest('button, a');
	if (!button) return;
	if (button.dataset.view) { event.preventDefault(); currentView = button.dataset.view; searchTerm = ''; replyTarget = null; document.querySelector('#global-search').value = ''; render(); return; }
	if (button.dataset.category) { activeCategory = button.dataset.category; render(); return; }
	if (button.dataset.joinRoom) {
		const room = rooms.find((item) => item.id === button.dataset.joinRoom);
		if (joinedRooms.has(room.id)) { activeRoomId = room.id; currentView = 'rooms'; render(); }
		else { joinedRooms.add(room.id); showToast(`Du gick med i ${room.name}.`); render(); }
		return;
	}
	if (button.dataset.room) { activeRoomId = button.dataset.room; replyTarget = null; render(); return; }
	if (button.dataset.dm) { activeDm = button.dataset.dm; currentView = 'messages'; render(); return; }
	if (button.dataset.themeOption) { setTheme(button.dataset.themeOption); render(); return; }
	if (button.dataset.friendFilter) {
		content.querySelectorAll('[data-friend-filter]').forEach((item) => item.classList.toggle('active', item === button));
		content.querySelectorAll('.person-card').forEach((card, index) => { card.hidden = button.dataset.friendFilter === 'online' && !people[index].online; });
		return;
	}
	if (button.dataset.toast) showToast(button.dataset.toast);
	// reply
	if (button.dataset.reply) { replyTarget = button.dataset.reply; render(); const ta = document.querySelector('textarea[name="message"]'); if (ta) ta.focus(); return; }
	if (button.hasAttribute('data-cancel-reply')) { replyTarget = null; render(); return; }
	// reactions open picker
	if (button.dataset.reactOpen) {
		const msgId = button.dataset.reactOpen;
		const emojis = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
		// toggle a simple picker via prompt-like inline: just cycle? Use quick add of 👍
		const msg = findMessage(msgId);
		if (!msg) return;
		// show a tiny picker by replacing button area? Instead: add 👍 if none
		let added = null;
		for (const e of emojis) {
			if (!(msg.reactions[e] || []).includes(profile.name)) { added = e; break; }
		}
		if (!added) added = emojis[0];
		toggleReaction(msgId, added);
		return;
	}
	if (button.dataset.react) {
		toggleReaction(button.dataset.react, button.dataset.emoji);
		return;
	}
});

function findMessage(id) {
	for (const r of rooms) { const m = r.messages.find((x) => x.id === id); if (m) return m; }
	return null;
}

function toggleReaction(msgId, emoji) {
	const msg = findMessage(msgId);
	if (!msg) return;
	msg.reactions[emoji] = msg.reactions[emoji] || [];
	const idx = msg.reactions[emoji].indexOf(profile.name);
	if (idx >= 0) msg.reactions[emoji].splice(idx, 1);
	else {
		msg.reactions[emoji].push(profile.name);
		// award XP to message author if not self
		if (msg.name !== profile.name) {
			profile.reactionsReceived = (profile.reactionsReceived || 0) + 1;
			saveProfile();
			checkBadges();
		}
	}
	if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
	render();
}

document.querySelector('#global-search').addEventListener('input', (event) => {
	searchTerm = event.target.value.trim().toLowerCase();
	if (currentView === 'discover' || currentView === 'friends') render();
});

document.addEventListener('submit', (event) => {
	if (event.target.matches('[data-message-form]')) {
		event.preventDefault();
		const form = event.target;
		const input = form.elements.message;
		const text = input.value.trim();
		if (!text) return;
		const stream = document.querySelector('#chat-stream');
		const sender = escapeHTML(profile.name);
		const room = rooms.find((r) => r.id === activeRoomId);
		const msg = newMsg(profile.name, 'nu', text, replyTarget);
		if (form.dataset.messageForm === 'room' && room) room.messages.push(msg);
		// XP
		profile.messageCount = (profile.messageCount || 0) + 1;
		awardXP(10, 'meddelande');
		// mentions
		const mentions = text.match(/@([A-Za-zÅÄÖåäö][\wÅÄÖåäö]*)/g) || [];
		for (const m of mentions) {
			const name = m.slice(1).toLowerCase();
			const person = people.find((p) => p.name.toLowerCase().startsWith(name));
			if (person) {
				// credit mention (demo: just toast)
			}
		}
		if (mentions.length) profile.mentionsReceived = (profile.mentionsReceived || 0) + 0; // placeholder
		replyTarget = null;
		input.value = '';
		render();
		if (stream) stream.scrollTop = stream.scrollHeight;
		showToast('+10 XP');
	}
	if (event.target.matches('#profile-form')) {
		event.preventDefault();
		const form = new FormData(event.target);
		profile.name = String(form.get('name')).trim();
		profile.handle = String(form.get('handle')).trim();
		profile.bio = String(form.get('bio')).trim();
		saveProfile();
		document.querySelectorAll('[data-profile-name]').forEach((element) => { element.textContent = profile.name; });
		document.querySelectorAll('.avatar-you').forEach((element) => { element.textContent = initials(profile.name); });
		updateLevelBadge();
		showToast('Din profil har sparats på den här enheten.');
		render();
	}
});

// mention autocomplete
document.addEventListener('input', (event) => {
	if (event.target.matches('textarea[name="message"]')) {
		const ta = event.target;
		const val = ta.value;
		const cursor = ta.selectionStart;
		const before = val.slice(0, cursor);
		const match = before.match(/@(\w*)$/);
		if (match) {
			mentionQuery = match[1].toLowerCase();
			showMentionPopover(ta, mentionQuery);
		} else {
			hideMentionPopover();
		}
	}
});

function showMentionPopover(ta, q) {
	const pop = document.querySelector('#mention-popover');
	if (!pop) return;
	const candidates = [...people.map((p) => p.name), profile.name].filter((n) => n.toLowerCase().includes(q) || q === '');
	if (!candidates.length) { pop.hidden = true; return; }
	pop.innerHTML = candidates.slice(0, 6).map((n) => `<button type="button" class="mention-item" data-mention="${escapeHTML(n)}">${escapeHTML(n)}</button>`).join('');
	pop.hidden = false;
	// position near textarea
	const rect = ta.getBoundingClientRect();
	const parent = ta.closest('.chat-room');
	if (parent) {
		const pr = parent.getBoundingClientRect();
		pop.style.left = (rect.left - pr.left) + 'px';
		pop.style.bottom = (pr.bottom - rect.top + 6) + 'px';
	}
}

function hideMentionPopover() {
	const pop = document.querySelector('#mention-popover');
	if (pop) pop.hidden = true;
}

document.addEventListener('click', (event) => {
	if (event.target.matches('.mention-item')) {
		const name = event.target.dataset.mention;
		const ta = document.querySelector('textarea[name="message"]');
		if (ta) {
			const val = ta.value;
			const cursor = ta.selectionStart;
			const before = val.slice(0, cursor).replace(/@\w*$/, '@' + name.split(' ')[0] + ' ');
			ta.value = before + val.slice(cursor);
			ta.focus();
			ta.selectionStart = ta.selectionEnd = before.length;
		}
		hideMentionPopover();
	}
});

document.addEventListener('keydown', (event) => {
	if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); document.querySelector('#global-search').focus(); }
	if (event.key === 'Escape') hideMentionPopover();
});

render();