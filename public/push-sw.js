self.addEventListener('push', event => {
	let payload = {};
	try { payload = event.data?.json() || {}; } catch { payload = { body: event.data?.text() || '' }; }
	const title = String(payload.title || 'CHATTER').slice(0, 100);
	const options = {
		body: String(payload.body || 'Du har ett nytt meddelande.').slice(0, 240),
		tag: String(payload.tag || payload.messageId || 'chatter-push').slice(0, 160),
		data: { url: String(payload.url || '/') },
	};
	event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
	event.notification.close();
	const target = new URL(event.notification.data?.url || '/', self.location.origin);
	if (target.origin !== self.location.origin) return;
	event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
		const existing = clients.find(client => new URL(client.url).origin === self.location.origin);
		if (existing) return existing.focus();
		return self.clients.openWindow(target.href);
	}));
});
