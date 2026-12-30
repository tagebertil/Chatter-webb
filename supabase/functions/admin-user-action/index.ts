import { createClient } from 'npm:@supabase/supabase-js@2';
import { trustedClientIp } from '../_shared/client-ip.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});
const usernameOk = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9_]{3,24}$/i.test(v.trim());

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL');
  const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  const anon = Deno.env.get('SUPABASE_ANON_KEY') || publishableKeys.default || Object.values(publishableKeys)[0];
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || secretKeys.default || Object.values(secretKeys)[0];
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!url || !anon || !service || !token) return reply({ error: 'Not authorized' }, 401);

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user: actor }, error: authError } = await auth.auth.getUser(token);
  if (authError || !actor) return reply({ error: 'Not authorized' }, 401);
  const [{ data: actorRole }, { data: actorProfile }] = await Promise.all([
    admin.from('account_roles').select('role').eq('user_id', actor.id).maybeSingle(),
    admin.from('profiles').select('account_status').eq('id', actor.id).maybeSingle(),
  ]);
  if (!actorRole || actorProfile?.account_status !== 'active' || !['OWNER', 'ADMIN'].includes(actorRole.role)) {
    return reply({ error: 'Not authorized' }, 403);
  }
  const clientIp = trustedClientIp(req.headers);
  if (!clientIp) return reply({ error: 'IP security verification is unavailable.' }, 503);
  const { data: ipBan, error: ipBanError } = await admin.rpc('security_ip_ban_check', { p_client_ip: clientIp });
  if (ipBanError) {
    console.error('admin-user-action: IP ban lookup failed', { code: ipBanError.code, message: ipBanError.message });
    return reply({ error: 'IP security verification is unavailable.' }, 503);
  }
  if (ipBan) return reply({ code: 'IP_BANNED', error: 'This IP address is blocked.', reason: ipBan.reason,
    appeal_contact: ipBan.appeal_contact, expires_at: ipBan.expires_at }, 403);

  const recordAdminAction = async (action: 'user_created' | 'user_deleted', targetId: string) => {
    const { error } = await admin.rpc('record_admin_action', {
      p_actor_id: actor.id, p_action: action, p_entity_type: 'user', p_entity_id: targetId, p_target_user_id: targetId,
    });
    if (error) console.error('admin-user-action: audit write failed', { action, code: error.code || 'unknown' });
  };

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Invalid request' }, 400); }

  if (body.action === 'create-user') {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const requestedRole = typeof body.role === 'string' ? body.role : 'USER';
    if (!usernameOk(username) || username === 'carl' || password.length < 10 || password.length > 128) {
      return reply({ error: 'Choose a valid username and a password of at least 10 characters. Carl is reserved.' }, 400);
    }
    if (!['USER', 'MODERATOR', 'ADMIN'].includes(requestedRole) ||
        (actorRole.role === 'ADMIN' && requestedRole === 'ADMIN')) {
      return reply({ error: 'This role cannot be assigned by your account.' }, 403);
    }
    const email = `${username}@accounts.chatter.invalid`;
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { username, display_name: username, chatter_username_auth: true },
    });
    if (createError || !created.user) return reply({ error: 'Account could not be created. Check whether the username is already taken.' }, 409);

    if (requestedRole !== 'USER') {
      const { error } = await admin.rpc('set_account_role_as_actor', {
        p_actor_id: actor.id, target_user: created.user.id, new_role: requestedRole,
      });
      if (error) {
        await admin.auth.admin.deleteUser(created.user.id);
        return reply({ error: 'Account was created but the requested role could not be assigned.' }, 403);
      }
    }
    await recordAdminAction('user_created', created.user.id);
    return reply({ ok: true, username }, 201);
  }

  if (body.action !== 'delete-user' || typeof body.user_id !== 'string') {
    return reply({ error: 'Invalid request' }, 400);
  }
  const [{ data: targetRole, error: targetRoleError }, { data: targetProfile, error: targetProfileError }] = await Promise.all([
    admin.from('account_roles').select('role').eq('user_id', body.user_id).maybeSingle(),
    admin.from('profiles').select('username').eq('id', body.user_id).maybeSingle(),
  ]);
  if (targetRoleError || targetProfileError) {
    console.error('admin-user-action: target authorization lookup failed', {
      roleError: targetRoleError?.message,
      profileError: targetProfileError?.message,
    });
    return reply({ error: 'Could not verify the target account permissions.' }, 503);
  }
  if (!targetRole || !targetProfile) return reply({ error: 'Account not found.' }, 404);
  if (targetRole.role === 'OWNER' || targetProfile.username.toLowerCase() === 'carl' ||
      (actorRole.role === 'ADMIN' && targetRole.role === 'ADMIN')) {
    return reply({ error: 'This account is protected' }, 403);
  }
  const { error } = await admin.auth.admin.deleteUser(body.user_id);
  if (error) return reply({ error: 'Could not remove account' }, 400);
  await recordAdminAction('user_deleted', body.user_id);
  return reply({ ok: true });
});
