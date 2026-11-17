import { createClient } from 'npm:@supabase/supabase-js@2';
import { trustedClientIp } from '../_shared/client-ip.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});
const validUsername = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9_]{3,24}$/i.test(value.trim());
const syntheticEmail = (username: string) => `${username.toLowerCase()}@accounts.chatter.invalid`;
const ipFingerprint = async (ip: string, key: string) => {
  const cryptoKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(ip)));
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
};
const recordLastTrustedIp = async (userId: string, clientIp: string) => {
  const { error } = await admin.rpc('security_record_user_ip', { p_user_id: userId, p_client_ip: clientIp });
  if (error) console.error('username-auth: trusted IP record could not be updated', { code: error.code, message: error.message });
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || publishableKeys.default || Object.values(publishableKeys)[0];
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || secretKeys.default || Object.values(secretKeys)[0];
  if (!url || !anonKey || !serviceKey) return respond({ error: 'Authentication service is not configured' }, 503);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return respond({ error: 'Invalid request' }, 400); }
  const action = body.action;
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!validUsername(username) || password.length < 1 || password.length > 128) {
    return respond({ error: 'Ange ett giltigt användarnamn och lösenord.' }, 400);
  }
  if (action !== 'login' && password.length < 10) {
    return respond({ error: 'Nya lösenord måste innehålla minst 10 tecken.' }, 400);
  }

  if (action === 'register' && username.toLowerCase() === 'carl') {
    return respond({ error: 'Det användarnamnet är reserverat.' }, 409);
  }

  if (action !== 'register' && action !== 'login') {
    return respond({ error: 'Ogiltig åtgärd.' }, 400);
  }

  const clientIp = trustedClientIp(req.headers);
  if (!clientIp) return respond({ error: 'IP-säkerhetskontrollen kunde inte verifieras. Försök igen via CHATTER-webbplatsen.' }, 503);
  const { data: ipBan, error: ipBanError } = await admin.rpc('security_ip_ban_check', { p_client_ip: clientIp });
  if (ipBanError) {
    console.error('username-auth: IP ban lookup failed', { code: ipBanError.code, message: ipBanError.message });
    return respond({ error: 'IP-säkerhetskontrollen är tillfälligt otillgänglig.' }, 503);
  }
  if (ipBan) {
    return respond({ code: 'IP_BANNED', error: 'Den här IP-adressen är spärrad.', reason: ipBan.reason,
      appeal_contact: ipBan.appeal_contact, expires_at: ipBan.expires_at }, 403);
  }

  if (action === 'register') {
    const bucketKey = await ipFingerprint(clientIp, serviceKey);
    const { data: allowed, error } = await admin.rpc('consume_username_signup_limit', { p_bucket_key: bucketKey });
    if (error) return respond({ error: 'Registreringen är inte konfigurerad ännu.' }, 503);
    if (!allowed) return respond({ error: 'För många registreringsförsök från den här anslutningen. Försök igen om en timme.' }, 429);
  }

  if (action === 'login') {
    const { data: profile, error: profileError } = await admin.from('profiles').select('id,username,account_status').eq('username', username.toLowerCase()).maybeSingle();
    if (profileError) {
      console.error('username-auth: profile lookup failed', { code: profileError.code, message: profileError.message, details: profileError.details, hint: profileError.hint });
      return respond({ error: 'Inloggningstjänsten kan inte läsa konton just nu. Kontrollera Edge Function-loggarna och databasmigreringarna.' }, 503);
    }
    if (!profile || profile.account_status === 'suspended') return respond({ error: 'Felaktigt användarnamn eller lösenord.' }, 401);
    const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(profile.id);
    if (authUserError) {
      console.error('username-auth: Auth user lookup failed', { status: authUserError.status, code: authUserError.code, message: authUserError.message });
      return respond({ error: 'Inloggningstjänsten kan inte kontrollera kontot just nu. Kontrollera Edge Function-loggarna.' }, 503);
    }
    const email = authUser.user?.email;
    if (!email) return respond({ error: 'Kontot kan inte logga in med användarnamn. Kontakta supporten.' }, 401);
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.code === 'invalid_credentials' || (error.status === 400 && /invalid login credentials/i.test(error.message))) {
        return respond({ error: 'Felaktigt användarnamn eller lösenord.' }, 401);
      }
      console.error('username-auth: password sign-in failed', { status: error.status, code: error.code, message: error.message });
      return respond({ error: 'Autentiseringstjänsten kunde inte verifiera kontot just nu. Kontrollera Edge Function-loggarna.' }, 503);
    }
    if (!data.session || data.user?.id !== profile.id) {
      console.error('username-auth: password sign-in returned no matching session', { profileId: profile.id, authUserId: data.user?.id, hasSession: Boolean(data.session) });
      return respond({ error: 'Autentiseringstjänsten kunde inte skapa en giltig session. Kontrollera Edge Function-loggarna.' }, 503);
    }

    if (profile.username.toLowerCase() === 'carl') {
      const { data: owners, error: ownersError } = await admin.from('account_roles').select('user_id').eq('role', 'OWNER').limit(1);
      if (ownersError) {
        console.error('username-auth: OWNER role lookup failed', { code: ownersError.code, message: ownersError.message, details: ownersError.details, hint: ownersError.hint });
        await auth.auth.signOut();
        return respond({ error: 'Behörigheterna kunde inte verifieras. Kontrollera Supabase-migreringen.' }, 503);
      }
      if (!owners?.length) {
        const { error: promotionError } = await admin.rpc('bootstrap_owner_role', { target_user: profile.id });
        if (promotionError) {
          console.error('username-auth: OWNER promotion failed', { code: promotionError.code, message: promotionError.message, details: promotionError.details, hint: promotionError.hint });
          const { data: roleAfterRace } = await admin.from('account_roles').select('role').eq('user_id', profile.id).maybeSingle();
          if (roleAfterRace?.role !== 'OWNER') {
            await auth.auth.signOut();
            return respond({ error: 'OWNER-behörigheten kunde inte verifieras. Kontrollera att migreringen är tillämpad.' }, 503);
          }
        }
      }
    }

    const { data: accountRole, error: roleError } = await admin.from('account_roles').select('role').eq('user_id', profile.id).maybeSingle();
    if (roleError || !accountRole) {
      if (roleError) console.error('username-auth: account role lookup failed', { code: roleError.code, message: roleError.message, details: roleError.details, hint: roleError.hint });
      else console.error('username-auth: account role row is missing', { profileId: profile.id });
      await auth.auth.signOut();
      return respond({ error: 'Kontobehörigheten kunde inte läsas. Kontrollera Supabase-migreringen.' }, 503);
    }
    await recordLastTrustedIp(profile.id, clientIp);
    return respond({ access_token: data.session.access_token, refresh_token: data.session.refresh_token, expires_in: data.session.expires_in, token_type: data.session.token_type, username: profile.username, role: accountRole.role });
  }

  const email = syntheticEmail(username);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: username.toLowerCase(), display_name: username, chatter_username_auth: true },
  });
  if (createError || !created.user) return respond({ error: 'Kontot kunde inte skapas. Kontrollera om användarnamnet redan används.' }, 409);

  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    await admin.auth.admin.deleteUser(created.user.id);
    return respond({ error: 'Kontot skapades inte färdigt. Försök igen.' }, 500);
  }
  await recordLastTrustedIp(created.user.id, clientIp);
  return respond({ access_token: data.session.access_token, refresh_token: data.session.refresh_token, expires_in: data.session.expires_in, token_type: data.session.token_type, username: username.toLowerCase() }, 201);
});
