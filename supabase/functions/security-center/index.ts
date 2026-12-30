import { createClient } from 'npm:@supabase/supabase-js@2';
import { inspectTrustedClientIp } from '../_shared/client-ip.js';
import { hasActiveOwnerAccess } from '../_shared/security-center-access.js';
import { isUuid, recordedIpResult } from '../_shared/security-center-data.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || publishableKeys.default || Object.values(publishableKeys)[0];
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || secretKeys.default || Object.values(secretKeys)[0];
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!url || !anonKey || !serviceKey || !token) return reply({ error: 'Not authorized' }, 401);

  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await auth.auth.getUser(token);
  if (authError || !user) return reply({ error: 'Not authorized' }, 401);
  const [{ data: accountRole, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    admin.from('account_roles').select('role').eq('user_id', user.id).maybeSingle(),
    admin.from('profiles').select('account_status').eq('id', user.id).maybeSingle(),
  ]);
  if (roleError || profileError) {
    console.error('security-center: owner authorization lookup failed', { roleCode: roleError?.code, profileCode: profileError?.code });
    return reply({ error: 'Could not verify OWNER access.' }, 503);
  }
  if (!hasActiveOwnerAccess(user, accountRole?.role, profile?.account_status)) {
    const denialReason = accountRole?.role !== 'OWNER' ? 'owner_role_required' : 'active_account_required';
    console.warn('security-center: request denied', {
      reason: denialReason, currentRole: accountRole?.role || 'missing',
      accountActive: profile?.account_status === 'active',
    });
    return reply({ error: 'OWNER access required.' }, 403);
  }
  const clientIpResult = inspectTrustedClientIp(req.headers);
  const clientIp = clientIpResult.ip;
  if (!clientIp) {
    console.warn('security-center: trusted client IP header unavailable', {
      header: 'cf-connecting-ip', status: clientIpResult.status,
    });
    return reply({ error: 'IP security verification is unavailable.' }, 503);
  }
  const { data: ipBan, error: ipBanError } = await admin.rpc('security_ip_ban_check', { p_client_ip: clientIp });
  if (ipBanError) {
    console.error('security-center: IP ban lookup failed', { code: ipBanError.code || 'unknown' });
    return reply({ error: 'IP security verification is unavailable.' }, 503);
  }
  if (ipBan) {
    console.warn('security-center: request denied', { reason: 'ip_ban_active' });
    return reply({ code: 'IP_BANNED', error: 'This IP address is blocked.', reason: ipBan.reason,
      appeal_contact: ipBan.appeal_contact, expires_at: ipBan.expires_at }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Invalid request.' }, 400); }
  if (body.action === 'lookup-user-ip') {
    if (!isUuid(body.user_id)) return reply({ error: 'Invalid user id.' }, 400);
    const { data, error } = await admin.rpc('owner_lookup_user_ip', {
      p_actor_id: user.id, p_target_user: body.user_id,
    });
    if (error) {
      console.error('security-center: user IP lookup failed', { code: error.code || 'unknown' });
      return reply({ error: 'Could not load the trusted IP record.' }, error.message?.includes('User not found') ? 404 : 503);
    }
    const result = recordedIpResult(data);
    console.info('security-center: user IP lookup completed', { recorded: result.recorded });
    return reply(result);
  }
  if (body.action === 'list-bans') {
    const { data, error } = await admin.rpc('owner_list_ip_bans', { p_actor_id: user.id });
    if (error) {
      console.error('security-center: ban list failed', { code: error.code, message: error.message });
      return reply({ error: 'Could not load IP bans.' }, 503);
    }
    return reply({ bans: data || [] });
  }
  if (body.action === 'list-audit') {
    const { data, error } = await admin.rpc('owner_list_security_audit', { p_actor_id: user.id });
    if (error) {
      console.error('security-center: audit list failed', { code: error.code, message: error.message });
      return reply({ error: 'Could not load security audit history.' }, 503);
    }
    return reply({ audit: data || [] });
  }
  if (body.action === 'create-ban') {
    const ip = typeof body.ip === 'string' ? body.ip.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const appealContact = typeof body.appeal_contact === 'string' ? body.appeal_contact.trim() : '';
    const expiresAt = body.expires_at === null ? null : typeof body.expires_at === 'string' ? body.expires_at : undefined;
    if (!ip || !reason || !appealContact || expiresAt === undefined || body.ack_shared_network !== true) {
      return reply({ error: 'IP, reason, appeal contact, expiry choice, and shared-network acknowledgement are required.' }, 400);
    }
    const { data, error } = await admin.rpc('owner_create_ip_ban', {
      p_ip: ip, p_reason: reason, p_appeal_contact: appealContact,
      p_expires_at: expiresAt, p_ack_shared_network: true,
      p_actor_id: user.id, p_request_ip: clientIp,
    });
    if (error) return reply({ error: error.message }, 400);
    return reply({ ok: true, id: data }, 201);
  }
  if (body.action === 'lift-ban') {
    if (typeof body.ban_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.ban_id)) {
      return reply({ error: 'Invalid ban id.' }, 400);
    }
    const { error } = await admin.rpc('owner_lift_ip_ban', { p_ban_id: body.ban_id, p_actor_id: user.id });
    if (error) return reply({ error: error.message }, 400);
    return reply({ ok: true });
  }
  return reply({ error: 'Invalid action.' }, 400);
});
