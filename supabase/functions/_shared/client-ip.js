// Only consume Cloudflare's edge-generated client address. Do not fall back to
// x-forwarded-for or any value from the request body/query string.
export function trustedClientIp(headers) {
	return inspectTrustedClientIp(headers).ip;
}

export function inspectTrustedClientIp(headers) {
	const rawValue = headers?.get?.('cf-connecting-ip');
	if (rawValue == null) return { ip: null, status: 'missing' };
	const value = rawValue.trim();
	if (!value || value.length > 45 || value.includes(',') || value.includes('/') || value.includes('%')) {
		return { ip: null, status: 'invalid' };
	}
	if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
		const octets = value.split('.').map(Number);
		return octets.every(part => part >= 0 && part <= 255)
			? { ip: value, status: 'accepted' }
			: { ip: null, status: 'invalid' };
	}
	if (value.includes(':') && /^[0-9a-f:.]+$/i.test(value)) return { ip: value.toLowerCase(), status: 'accepted' };
	return { ip: null, status: 'invalid' };
}
