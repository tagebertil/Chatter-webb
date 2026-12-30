export async function recordLastTrustedIp(adminClient, userId, clientIp, action, logger = console) {
	try {
		const { error } = await adminClient.rpc('security_record_user_ip', {
			p_user_id: userId,
			p_client_ip: clientIp,
		});
		if (error) {
			logger.error('username-auth: trusted IP record could not be updated', {
				action,
				code: error.code || 'unknown',
				userIdPresent: Boolean(userId),
			});
			return false;
		}
		logger.info('username-auth: trusted IP record RPC succeeded', {
			action,
			userIdPresent: Boolean(userId),
		});
		return true;
	} catch (error) {
		logger.error('username-auth: trusted IP record request failed', {
			action,
			errorType: error instanceof Error ? error.name : 'UnknownError',
			userIdPresent: Boolean(userId),
		});
		return false;
	}
}
