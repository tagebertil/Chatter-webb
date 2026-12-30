export function hasActiveOwnerAccess(user, role, accountStatus) {
	return Boolean(user?.id) && role === 'OWNER' && accountStatus === 'active';
}
