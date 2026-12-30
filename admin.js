const icons = {
	overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
	users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm10 10v-2a4 4 0 0 0-3-3.9m-1-12a4 4 0 0 1 0 7.8"/>',
	shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
	logout: '<path d="M10 17l5-5-5-5m5 5H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',
	theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
	plus: '<path d="M12 5v14m-7-7h14"/>',
	usersStat: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm10 10v-2a4 4 0 0 0-3-3.9"/>',
	online: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/>',
	report: '<path d="M4 21V5m0 0c5-4 10 4 16 0v11c-6 4-11-4-16 0"/>',
	ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
	message: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
};

const users = [
	{ id: 'usr_8f12a', name: 'Maja Lind', handle: '@majalind', joined: '2025-08-14', status: 'Active', online: true, lastActive: '2 min ago' },
	{ id: 'usr_2d90c', name: 'Noah Berg', handle: '@noahb', joined: '2025-11-03', status: 'Active', online: true, lastActive: '8 min ago' },
	{ id: 'usr_a7e31', name: 'Lina Ek', handle: '@linaek', joined: '2026-01-21', status: 'Active', online: false, lastActive: '1 hr ago' },
	{ id: 'usr_4c211', name: 'Sam Nilsson', handle: '@samn', joined: '2026-02-02', status: 'Suspended', online: false, lastActive: 'Yesterday' },
	{ id: 'usr_093bd', name: 'Amina Yusuf', handle: '@aminay', joined: '2026-03-17', status: 'Active', online: false, lastActive: '3 hr ago' },
	{ id: 'usr_e610a', name: 'Elliot Holm', handle: '@ellioth', joined: '2026-04-04', status: 'Banned', online: false, lastActive: 'Oct 28' },
	{ id: 'usr_536dd', name: 'Vera Dahl', handle: '@verad', joined: '2026-06-11', status: 'Active', online: true, lastActive: '12 min ago' },
];

const admins = [
	{ id: 'adm_owner', name: 'CHATTER Owner', handle: '@owner', role: 'Owner', assigned: '2025-01-01', status: 'Active', lastActive: 'Now' },
	{ id: 'adm_102', name: 'Jordan Lee', handle: '@jordanlee', role: 'Head Admin', assigned: '2025-06-12', status: 'Active', lastActive: '14 min ago' },
	{ id: 'adm_217', name: 'Taylor Kim', handle: '@taylork', role: 'Assistant Admin', assigned: '2026-02-28', status: 'Active', lastActive: '1 hr ago' },
	{ id: 'adm_304', name: 'Morgan Reed', handle: '@morganr', role: 'Assistant Admin', assigned: '2026-04-09', status: 'Active', lastActive: 'Yesterday' },
];

const reports = [
	{ reporter: 'Maja Lind', subject: 'Elliot Holm', reason: 'Harassment', excerpt: '“Leave me alone, nobody wants you here.”', time: '12 min ago', status: 'Pending' },
	{ reporter: 'Noah Berg', subject: 'Sam Nilsson', reason: 'Spam', excerpt: 'Repeated promotional links in #general', time: '38 min ago', status: 'Pending' },
	{ reporter: 'Lina Ek', subject: 'Unknown user', reason: 'Inappropriate content', excerpt: 'Message reported in a public room', time: '1 hr ago', status: 'Under review' },
];

const content = document.querySelector('#admin-content');
const modalRoot = document.querySelector('#admin-modal-root');
const roleNames = { owner: 'Owner', head: 'Head Admin', assistant: 'Assistant Admin' };
const pageNames = { overview: 'Overview', users: 'Users', administrators: 'Administrators' };
let currentPage = 'overview';
let currentRole = 'owner';
let theme = localStorage.getItem('chatter-theme') || 'auto';
let userQuery = '';
let userFilter = 'All statuses';
let adminQuery = '';
let modalState = null;
const auditEvents = [
	{ action: 'Report moved to under review', actor: 'Taylor Kim', target: 'Report #R-2041', time: '8 min ago' },
	{ action: 'Temporary suspension issued', actor: 'Jordan Lee', target: 'Sam Nilsson', time: 'Yesterday, 16:42' },
	{ action: 'Public room description updated', actor: 'CHATTER Owner', target: '#technology', time: 'Yesterday, 11:08' },
	{ action: 'Assistant Admin assigned', actor: 'CHATTER Owner', target: 'Taylor Kim', time: 'Feb 28, 2026' },
];

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || ''}</svg>`;
const initials = (name) => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const roleClass = (role) => role.toLowerCase().replaceAll(' ', '-');
const formatDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function applyTheme(nextTheme) {
	theme = nextTheme;
	document.documentElement.dataset.theme = theme;
	localStorage.setItem('chatter-theme', theme);
	document.querySelector('#theme-label').textContent = theme === 'auto' ? 'System' : theme === 'dark' ? 'Dark' : 'Light';
	document.querySelector('meta[name="theme-color"]').content = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? '#090909' : '#ffffff';
}

function showToast(message) {
	const toast = document.createElement('div');
	toast.className = 'admin-toast';
	toast.textContent = message;
	document.querySelector('#admin-toast-region').append(toast);
	window.setTimeout(() => toast.remove(), 3200);
}

function avatar(name, extraClass = '') {
	return `<span class="admin-avatar ${extraClass}" aria-hidden="true">${escapeHTML(initials(name))}</span>`;
}

function statCard(label, value, caption, iconName) {
	return `<article class="stat-card"><div class="stat-topline"><span>${label}</span><span class="stat-icon">${icon(iconName)}</span></div><strong class="stat-value">${value}</strong><small class="stat-caption">${caption}</small></article>`;
}

function renderOverview() {
	const onlineUsers = users.filter((user) => user.online).length;
	const bannedUsers = users.filter((user) => user.status === 'Banned').length;
	const pendingReports = reports.filter((report) => report.status === 'Pending').length;
	return `<div class="admin-page-heading"><div><span class="admin-eyebrow">PLATFORM SNAPSHOT · SAMPLE DATA</span><h1>Overview</h1><p>Current activity across the CHATTER community.</p></div><span class="panel-caption">Updated just now</span></div>
		<div class="stat-grid">
			${statCard('Total Users', users.length.toLocaleString(), 'Registered sample accounts', 'usersStat')}
			${statCard('Online Users', onlineUsers.toLocaleString(), 'Currently online', 'online')}
			${statCard('Total Administrators', admins.length.toLocaleString(), 'Across all admin roles', 'shield')}
			${statCard('Pending Reports', pendingReports.toLocaleString(), 'Waiting for review', 'report')}
			${statCard('Banned Users', bannedUsers.toLocaleString(), 'Permanent bans', 'ban')}
			${statCard('Messages Today', '1,284', 'Illustrative sample count', 'message')}
		</div>
		<div class="dashboard-grid">
			<section class="admin-panel"><header class="admin-panel-header"><h2>Recent Activity</h2><span class="panel-caption">Demo audit feed</span></header><div class="activity-list">${auditEvents.slice(0, 4).map((event) => `<article class="activity-row"><span class="activity-mark">${icon('overview')}</span><div class="activity-copy"><p><strong>${escapeHTML(event.actor)}</strong> ${escapeHTML(event.action.toLowerCase())}</p><small>${escapeHTML(event.target)} · ${escapeHTML(event.time)}</small></div></article>`).join('')}</div></section>
			<section class="admin-panel"><header class="admin-panel-header"><h2>Pending Reports</h2><span class="panel-caption">${pendingReports} pending</span></header><div class="report-list">${reports.filter((report) => report.status === 'Pending').map((report) => `<article class="report-row"><span class="activity-mark">${icon('report')}</span><div class="report-copy"><p><strong>${escapeHTML(report.reason)}</strong> · ${escapeHTML(report.subject)}</p><span class="report-reason">${escapeHTML(report.excerpt)}</span><small>Reported by ${escapeHTML(report.reporter)} · ${escapeHTML(report.time)}</small></div></article>`).join('')}</div></section>
		</div>`;
}

function renderUsers() {
	const filteredUsers = users.filter((user) => {
		const matchesQuery = `${user.name} ${user.handle} ${user.id}`.toLowerCase().includes(userQuery.toLowerCase());
		return matchesQuery && (userFilter === 'All statuses' || user.status === userFilter);
	});
	const canManageAccounts = currentRole !== 'assistant';
	return `<div class="admin-page-heading"><div><span class="admin-eyebrow">ACCOUNT DIRECTORY · SAMPLE DATA</span><h1>Users</h1><p>Search accounts and review their current status.</p></div></div>
		<p class="section-note">User records and actions are local examples. Moderation is available only in this demo interface and is not connected to authenticated accounts.</p>
		<div class="table-toolbar"><input class="admin-search" id="user-search" type="search" value="${escapeHTML(userQuery)}" placeholder="Search name or user ID" aria-label="Search users" /><div class="table-tools"><select class="admin-select" id="user-status-filter" aria-label="Filter users by status">${['All statuses', 'Active', 'Suspended', 'Banned'].map((status) => `<option ${userFilter === status ? 'selected' : ''}>${status}</option>`).join('')}</select><span class="panel-caption">${filteredUsers.length} of ${users.length} users</span></div></div>
		<div class="table-wrap"><table class="admin-table"><thead><tr><th>User</th><th>User ID</th><th>Registered</th><th>Status</th><th>Last active</th><th>Actions</th></tr></thead><tbody>${filteredUsers.length ? filteredUsers.map((user) => `<tr><td><div class="table-user">${avatar(user.name)}<span><button type="button" data-user-profile="${user.id}">${escapeHTML(user.name)}</button><small>${escapeHTML(user.handle)}</small></span></div></td><td class="user-id">${escapeHTML(user.id)}</td><td>${formatDate(user.joined)}</td><td><span class="status-label ${user.status.toLowerCase()}">${escapeHTML(user.status)}</span></td><td class="table-muted">${escapeHTML(user.lastActive)}</td><td><div class="row-actions"><button class="admin-button small" type="button" data-user-action="warn" data-user-id="${user.id}">Warn</button>${user.status === 'Suspended' ? `<button class="admin-button small" type="button" data-user-action="unsuspend" data-user-id="${user.id}">Restore</button>` : user.status === 'Active' ? `<button class="admin-button small" type="button" data-user-action="suspend" data-user-id="${user.id}">Suspend</button>` : ''}${canManageAccounts ? `${user.status !== 'Banned' ? `<button class="admin-button small" type="button" data-user-action="ban" data-user-id="${user.id}">Ban</button>` : ''}<button class="admin-button small danger" type="button" data-user-action="delete" data-user-id="${user.id}">Remove</button>` : ''}</div></td></tr>`).join('') : '<tr><td class="empty-table" colspan="6">No users match these filters.</td></tr>'}</tbody></table></div>`;
}

function renderAdministrators() {
	const filteredAdmins = admins.filter((admin) => `${admin.name} ${admin.handle} ${admin.role}`.toLowerCase().includes(adminQuery.toLowerCase()));
	const isOwner = currentRole === 'owner';
	return `<div class="admin-page-heading"><div><span class="admin-eyebrow">ACCESS DIRECTORY · SAMPLE DATA</span><h1>Administrators</h1><p>Review the people assigned to platform administration.</p></div>${isOwner ? `<button class="admin-button primary" type="button" data-open-modal="add-admin">${icon('plus')} Add Administrator</button>` : ''}</div>
		${!isOwner ? '<p class="section-note">This role has read-only access to the sample administrator directory. Role preview is a UI demonstration, not an authorization check.</p>' : '<p class="section-note">The Owner record is fixed in this demo. Add, role-change, and removal actions update sample data in this page only.</p>'}
		<div class="table-toolbar"><input class="admin-search" id="admin-search" type="search" value="${escapeHTML(adminQuery)}" placeholder="Search administrators" aria-label="Search administrators" /><span class="panel-caption">${filteredAdmins.length} administrators</span></div>
		<div class="table-wrap"><table class="admin-table"><thead><tr><th>Administrator</th><th>Role</th><th>Assigned</th><th>Status</th><th>Last active</th><th>Actions</th></tr></thead><tbody>${filteredAdmins.length ? filteredAdmins.map((admin) => `<tr><td><div class="table-user">${avatar(admin.name, admin.role === 'Owner' ? 'owner-avatar' : '')}<span><strong>${escapeHTML(admin.name)}</strong><small>${escapeHTML(admin.handle)}</small></span></div></td><td><span class="role-label ${roleClass(admin.role)}">${escapeHTML(admin.role)}</span></td><td>${formatDate(admin.assigned)}</td><td><span class="status-label">${escapeHTML(admin.status)}</span></td><td class="table-muted">${escapeHTML(admin.lastActive)}</td><td><div class="row-actions">${isOwner && admin.role !== 'Owner' ? `<button class="admin-button small" type="button" data-edit-admin="${admin.id}">Change role</button><button class="admin-button small danger" type="button" data-remove-admin="${admin.id}">Remove</button>` : admin.role === 'Owner' ? '<span class="table-muted">Protected Owner</span>' : '<span class="table-muted">Read only</span>'}</div></td></tr>`).join('') : '<tr><td class="empty-table" colspan="6">No administrators match your search.</td></tr>'}</tbody></table></div>`;
}

function render() {
	document.querySelector('#admin-page-title').textContent = pageNames[currentPage];
	document.querySelector('#sidebar-role').textContent = `${roleNames[currentRole]} · demo`;
	document.querySelectorAll('[data-page]').forEach((button) => button.classList.toggle('active', button.dataset.page === currentPage));
	const pages = { overview: renderOverview, users: renderUsers, administrators: renderAdministrators };
	content.innerHTML = pages[currentPage]();
	content.querySelectorAll('[data-admin-icon]').forEach((element) => { element.innerHTML = icon(element.dataset.adminIcon); });
	if (modalState) renderModal();
}

function openModal(state) {
	modalState = state;
	renderModal();
}

function closeModal() {
	modalState = null;
	modalRoot.innerHTML = '';
}

function renderModal() {
	if (!modalState) return;
	const state = modalState;
	if (state.type === 'profile') {
		modalRoot.innerHTML = `<div class="admin-modal-root"><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">User profile</h2><p>Sample account details</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><div class="admin-dialog-body"><div class="table-user">${avatar(state.user.name)}<span><strong>${escapeHTML(state.user.name)}</strong><small>${escapeHTML(state.user.handle)}</small></span></div><div class="profile-facts"><div class="profile-fact"><span>User ID</span><strong>${escapeHTML(state.user.id)}</strong></div><div class="profile-fact"><span>Registered</span><strong>${formatDate(state.user.joined)}</strong></div><div class="profile-fact"><span>Status</span><strong>${escapeHTML(state.user.status)}</strong></div><div class="profile-fact"><span>Last active</span><strong>${escapeHTML(state.user.lastActive)}</strong></div></div></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-close-modal>Close</button></footer></section></div>`;
		return;
	}
	if (state.type === 'edit-admin') {
		modalRoot.innerHTML = `<div class="admin-modal-root"><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">Change administrator role</h2><p>${escapeHTML(state.admin.name)} · local sample data only</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><form id="edit-admin-form"><div class="admin-dialog-body"><div class="admin-field"><label for="edit-role">New role</label><select id="edit-role" name="role"><option ${state.admin.role === 'Head Admin' ? 'selected' : ''}>Head Admin</option><option ${state.admin.role === 'Assistant Admin' ? 'selected' : ''}>Assistant Admin</option></select></div></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-close-modal>Cancel</button><button class="admin-button primary" type="submit">Review change</button></footer></form></section></div>`;
		return;
	}
	if (state.type === 'confirm-edit-admin') {
		modalRoot.innerHTML = `<div class="admin-modal-root"><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">Confirm role change</h2><p>Role changes appear in the demo activity feed.</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><div class="admin-dialog-body"><p class="subheading">Change <strong>${escapeHTML(state.admin.name)}</strong> to <strong>${escapeHTML(state.role)}</strong>?</p></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-back-to-edit>Back</button><button class="admin-button primary" type="button" data-confirm="edit-admin">Confirm role change</button></footer></section></div>`;
		return;
	}
	if (state.type === 'confirm-remove-admin') {
		modalRoot.innerHTML = `<div class="admin-modal-root"><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">Remove administrator access</h2><p>This action affects sample data in this page only.</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><div class="admin-dialog-body"><p class="subheading">Remove admin access for <strong>${escapeHTML(state.admin.name)}</strong>?</p></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-close-modal>Cancel</button><button class="admin-button primary" type="button" data-confirm="remove-admin">Confirm removal</button></footer></section></div>`;
		return;
	}
	if (state.type === 'add-admin') {
		const assignedIds = new Set(admins.map((admin) => admin.id));
		const eligible = users.filter((user) => user.status === 'Active' && !assignedIds.has(user.id));
		modalRoot.innerHTML = `<div class="admin-modal-root" data-modal-backdrop><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">Add Administrator</h2><p>Select an active user and assign a moderation role.</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><form id="add-admin-form"><div class="admin-dialog-body"><div class="admin-field"><label for="add-admin-search">Search users</label><input id="add-admin-search" type="search" placeholder="Search by name or username" autocomplete="off" /></div><div class="admin-field"><label for="admin-user-select">Select user</label><select id="admin-user-select" name="userId" required>${eligible.map((user) => `<option value="${user.id}">${escapeHTML(user.name)} · ${escapeHTML(user.handle)}</option>`).join('')}</select></div><div class="admin-field"><label for="admin-role-select">Assign role</label><select id="admin-role-select" name="role"><option>Head Admin</option><option>Assistant Admin</option></select></div><p class="panel-caption">This demo adds a row locally. Production role assignment must be authorized and audited by the server.</p></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-close-modal>Cancel</button><button class="admin-button primary" type="submit">Review assignment</button></footer></form></section></div>`;
		return;
	}
	if (state.type === 'confirm-add') {
		modalRoot.innerHTML = `<div class="admin-modal-root"><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">Confirm administrator assignment</h2><p>This is a local demo change only.</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><div class="admin-dialog-body"><p class="subheading">Add <strong>${escapeHTML(state.user.name)}</strong> as <strong>${escapeHTML(state.role)}</strong>?</p></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-back-to-add>Back</button><button class="admin-button primary" type="button" data-confirm="add-admin">Confirm assignment</button></footer></section></div>`;
		return;
	}
	if (state.type === 'confirm-action') {
		modalRoot.innerHTML = `<div class="admin-modal-root"><section class="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="admin-dialog-header"><div><h2 id="dialog-title">Confirm ${escapeHTML(state.title)}</h2><p>This action affects sample data in this page only.</p></div><button class="dialog-close" type="button" data-close-modal aria-label="Close">×</button></header><div class="admin-dialog-body"><p class="subheading">${escapeHTML(state.description)}</p><div class="admin-field"><label for="action-note">Reason or internal note</label><textarea id="action-note" maxlength="240" placeholder="Add context for the demo activity log"></textarea></div></div><footer class="admin-dialog-actions"><button class="admin-button" type="button" data-close-modal>Cancel</button><button class="admin-button primary" type="button" data-confirm="user-action">Confirm ${escapeHTML(state.title)}</button></footer></section></div>`;
	}
}

function addAudit(action, target) {
	auditEvents.unshift({ action, actor: `CHATTER ${roleNames[currentRole]}`, target, time: 'Just now' });
	if (auditEvents.length > 8) auditEvents.pop();
}

function performUserAction() {
	if (currentRole === 'assistant' && modalState.action !== 'warn' && modalState.action !== 'suspend') {
		showToast('Assistant Admin demo role cannot perform this action.');
		closeModal();
		return;
	}
	const user = users.find((item) => item.id === modalState.userId);
	if (!user) return closeModal();
	const note = modalRoot.querySelector('#action-note')?.value.trim();
	const action = modalState.action;
	if (action === 'warn') showToast(`Warning logged for ${user.name} (demo).`);
	if (action === 'suspend') { user.status = 'Suspended'; user.online = false; }
	if (action === 'unsuspend') user.status = 'Active';
	if (action === 'ban') { user.status = 'Banned'; user.online = false; }
	if (action === 'delete') users.splice(users.indexOf(user), 1);
	const labels = { warn: 'User warned', suspend: 'User suspended', unsuspend: 'User suspension lifted', ban: 'User banned', delete: 'User account removed' };
	addAudit(labels[action], `${user.name}${note ? ` · ${note}` : ''}`);
	closeModal();
	render();
	if (action !== 'warn') showToast(`${labels[action]} in sample data.`);
}

applyTheme(theme);
document.querySelector('#role-preview').addEventListener('change', (event) => { currentRole = event.target.value; render(); });

document.addEventListener('click', (event) => {
	const button = event.target.closest('button');
	if (!button) return;
	if (button.dataset.page) { currentPage = button.dataset.page; userQuery = ''; adminQuery = ''; render(); return; }
	if (button.hasAttribute('data-theme-cycle')) {
		const themes = ['auto', 'dark', 'light'];
		applyTheme(themes[(themes.indexOf(theme) + 1) % themes.length]);
		return;
	}
	if (button.hasAttribute('data-open-modal')) {
		if (currentRole !== 'owner') return showToast('Only the Owner role can assign administrators in this demo.');
		if (!users.some((user) => user.status === 'Active' && !admins.some((admin) => admin.id === user.id))) return showToast('No eligible sample users remain.');
		openModal({ type: 'add-admin' });
		return;
	}
	if (button.hasAttribute('data-close-modal') || event.target === modalRoot.firstElementChild) { closeModal(); return; }
	if (button.hasAttribute('data-back-to-add')) { openModal({ type: 'add-admin' }); return; }
	if (button.hasAttribute('data-back-to-edit')) { openModal({ type: 'edit-admin', admin: modalState.admin }); return; }
	if (button.dataset.userProfile) {
		const user = users.find((item) => item.id === button.dataset.userProfile);
		if (user) openModal({ type: 'profile', user });
		return;
	}
	if (button.dataset.userAction) {
		const user = users.find((item) => item.id === button.dataset.userId);
		if (!user) return;
		const action = button.dataset.userAction;
		const details = {
			warn: ['warning', `Log a warning for ${user.name}?`],
			suspend: ['temporary suspension', `Temporarily suspend ${user.name}?`],
			unsuspend: ['restore access', `Restore access for ${user.name}?`],
			ban: ['ban', `Ban ${user.name} from CHATTER?`],
			delete: ['account removal', `Remove the sample account for ${user.name}? This cannot be undone in this demo.`],
		};
		openModal({ type: 'confirm-action', userId: user.id, action, title: details[action][0], description: details[action][1] });
		return;
	}
	if (button.dataset.editAdmin) {
		if (currentRole !== 'owner') return showToast('Only Owner can change administrator roles.');
		const admin = admins.find((item) => item.id === button.dataset.editAdmin);
		if (admin && admin.role !== 'Owner') openModal({ type: 'edit-admin', admin });
		return;
	}
	if (button.dataset.removeAdmin) {
		if (currentRole !== 'owner') return showToast('Only Owner can remove administrator access.');
		const admin = admins.find((item) => item.id === button.dataset.removeAdmin);
		if (admin && admin.role !== 'Owner') openModal({ type: 'confirm-remove-admin', admin });
		return;
	}
	if (button.dataset.confirm === 'add-admin' && modalState?.type === 'confirm-add') {
		if (currentRole !== 'owner') return showToast('Owner role required.');
		admins.push({ id: modalState.user.id, name: modalState.user.name, handle: modalState.user.handle, role: modalState.role, assigned: new Date().toISOString().slice(0, 10), status: 'Active', lastActive: modalState.user.lastActive });
		addAudit('Administrator role assigned', `${modalState.user.name} · ${modalState.role}`);
		closeModal(); currentPage = 'administrators'; render(); showToast('Administrator added to sample data.'); return;
	}
	if (button.dataset.confirm === 'user-action' && modalState?.type === 'confirm-action') { performUserAction(); return; }
	if (button.dataset.confirm === 'edit-admin' && modalState?.type === 'confirm-edit-admin') {
		if (currentRole !== 'owner') return showToast('Owner role required.');
		const admin = admins.find((item) => item.id === modalState.admin.id);
		const role = modalState.role;
		if (admin && admin.role !== 'Owner' && roleNamesByLabel.has(role)) { admin.role = role; addAudit('Administrator role changed', `${admin.name} · ${role}`); }
		closeModal(); render(); showToast('Administrator role changed in sample data.'); return;
	}
	if (button.dataset.confirm === 'remove-admin' && modalState?.type === 'confirm-remove-admin') {
		if (currentRole !== 'owner') return showToast('Owner role required.');
		const admin = admins.find((item) => item.id === modalState.admin.id);
		if (admin && admin.role !== 'Owner') { admins.splice(admins.indexOf(admin), 1); addAudit('Administrator access removed', admin.name); }
		closeModal(); render(); showToast('Administrator removed from sample data.');
	}
});

const roleNamesByLabel = new Set(['Head Admin', 'Assistant Admin']);

document.addEventListener('input', (event) => {
	if (event.target.id === 'user-search') { userQuery = event.target.value; const start = event.target.selectionStart; render(); const input = document.querySelector('#user-search'); input?.focus(); input?.setSelectionRange(start, start); }
	if (event.target.id === 'add-admin-search' && modalState?.type === 'add-admin') {
		const filter = event.target.value.toLowerCase();
		const select = document.querySelector('#admin-user-select');
		const selected = select.value;
		const eligible = users.filter((user) => user.status === 'Active' && !admins.some((admin) => admin.id === user.id) && `${user.name} ${user.handle}`.toLowerCase().includes(filter));
		select.innerHTML = eligible.map((user) => `<option value="${user.id}" ${user.id === selected ? 'selected' : ''}>${escapeHTML(user.name)} · ${escapeHTML(user.handle)}</option>`).join('');
	}
	if (event.target.id === 'admin-search' && !modalState) { adminQuery = event.target.value; const start = event.target.selectionStart; render(); const input = document.querySelector('#admin-search'); input?.focus(); input?.setSelectionRange(start, start); }
});

document.addEventListener('change', (event) => {
	if (event.target.id === 'user-status-filter') { userFilter = event.target.value; render(); }
});

document.addEventListener('submit', (event) => {
	if (event.target.id === 'add-admin-form') {
		event.preventDefault();
		if (currentRole !== 'owner') return showToast('Owner role required.');
		const user = users.find((item) => item.id === event.target.elements.userId.value);
		if (!user || admins.some((admin) => admin.id === user.id)) return showToast('Select an eligible user.');
		openModal({ type: 'confirm-add', user, role: event.target.elements.role.value });
	}
	if (event.target.id === 'edit-admin-form') {
		event.preventDefault();
		if (currentRole !== 'owner') return showToast('Owner role required.');
		const role = event.target.elements.role.value;
		if (!roleNamesByLabel.has(role) || modalState?.type !== 'edit-admin' || modalState.admin.role === 'Owner') return showToast('Select an allowed administrator role.');
		openModal({ type: 'confirm-edit-admin', admin: modalState.admin, role });
	}
});

document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && modalState) closeModal(); });

document.addEventListener('click', (event) => {
	if (event.target === modalRoot.querySelector('[data-modal-backdrop]')) closeModal();
});

render();