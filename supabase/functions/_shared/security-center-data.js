export function isUuid(value) {
	return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function recordedIpResult(record) {
	if (!record || typeof record.ip_address !== 'string' || !record.ip_address || typeof record.recorded_at !== 'string' || !record.recorded_at) {
		return { recorded: false };
	}
	return { recorded: true, ip_address: record.ip_address, recorded_at: record.recorded_at };
}
