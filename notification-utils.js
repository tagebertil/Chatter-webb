export function notificationDefaults(profile = {}) {
	return {
		enabled: profile.notifications_enabled !== false,
		sound: profile.notification_sound !== false,
		desktop: profile.desktop_notifications === true,
	};
}

export function unreadTotal(directCounts = [], roomCounts = []) {
	return [...directCounts, ...roomCounts].reduce((total, row) => total + Math.max(0, Number(row.unread_count) || 0), 0);
}

export function createMessageDedupe(limit = 500) {
	const seen = new Set();
	const order = [];
	return id => {
		if (!id || seen.has(id)) return false;
		seen.add(id);
		order.push(id);
		if (order.length > limit) seen.delete(order.shift());
		return true;
	};
}

export function notificationMessage(message, maxLength = 140) {
	const text = String(message || '').trim();
	return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}
