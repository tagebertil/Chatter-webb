-- OWNER-only IP bans for the CHATTER app's Supabase PostgREST API and
-- Edge Functions. Does not change account roles or existing application data.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table if not exists private.ip_bans (
  id uuid primary key default gen_random_uuid(),
  ip_address inet not null,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  appeal_contact text not null check (char_length(btrim(appeal_contact)) between 3 and 200),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  lifted_by uuid references public.profiles(id) on delete set null,
  lifted_at timestamptz,
  check (expires_at is null or expires_at > created_at),
  check ((lifted_by is null) = (lifted_at is null))
);
alter table private.ip_bans enable row level security;
revoke all on private.ip_bans from public, anon, authenticated, service_role;
create index if not exists ip_bans_lookup_idx on private.ip_bans(ip_address,lifted_at,expires_at);

create table if not exists private.security_access_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('list_bans','list_audit','create_ban','lift_ban')),
  ban_id uuid references private.ip_bans(id) on delete set null,
  occurred_at timestamptz not null default now()
);
alter table private.security_access_log enable row level security;
revoke all on private.security_access_log from public, anon, authenticated, service_role;
create index if not exists security_access_log_time_idx on private.security_access_log(occurred_at desc);

-- Read the platform-injected Cloudflare address only. Never use caller-supplied
-- X-Forwarded-For as the decision source.
create or replace function private.request_client_ip()
returns inet
language plpgsql stable security definer set search_path = ''
as $$
declare
  headers jsonb;
  client_ip text;
  parsed_ip inet;
begin
  headers := nullif(current_setting('request.headers', true), '')::jsonb;
  client_ip := nullif(btrim(headers->>'cf-connecting-ip'), '');
  if client_ip is null or client_ip like '%,%' or client_ip like '%/%' or client_ip like '%\%%' then
    return null;
  end if;
  begin
    parsed_ip := client_ip::inet;
  exception when invalid_text_representation then
    return null;
  end;
  if masklen(parsed_ip) <> (case when family(parsed_ip) = 4 then 32 else 128 end) then
    return null;
  end if;
  return parsed_ip;
end;
$$;
revoke all on function private.request_client_ip() from public, anon, authenticated, service_role;

create or replace function private.require_owner_actor(p_actor_id uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare actor uuid;
begin
  if auth.role() = 'service_role' then
    actor := p_actor_id;
    if actor is null or not exists (
      select 1 from public.account_roles r join public.profiles p on p.id=r.user_id
      where r.user_id=actor and r.role='OWNER' and p.account_status='active'
    ) then raise exception 'Not authorized'; end if;
  else
    actor := auth.uid();
    if actor is null or (p_actor_id is not null and p_actor_id <> actor)
       or not public.has_any_role(array['OWNER']) then raise exception 'Not authorized'; end if;
  end if;
  return actor;
end;
$$;
revoke all on function private.require_owner_actor(uuid) from public, anon, authenticated, service_role;

-- Service-role callers may only ask whether a server-derived address is banned.
create or replace function public.security_ip_ban_check(p_client_ip text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  checked_ip inet;
  result jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  if p_client_ip is null or btrim(p_client_ip) = '' then raise exception 'A server-derived IP address is required'; end if;
  checked_ip := p_client_ip::inet;
  if masklen(checked_ip) <> (case when family(checked_ip) = 4 then 32 else 128 end) then
    raise exception 'A single IP address is required';
  end if;
  select jsonb_build_object('reason', b.reason, 'appeal_contact', b.appeal_contact, 'expires_at', b.expires_at)
    into result
  from private.ip_bans b
  where b.ip_address = checked_ip
    and b.lifted_at is null
    and (b.expires_at is null or b.expires_at > now())
  order by b.created_at desc
  limit 1;
  return result;
end;
$$;
revoke all on function public.security_ip_ban_check(text) from public, anon, authenticated;
grant execute on function public.security_ip_ban_check(text) to service_role;

create or replace function public.owner_list_ip_bans(p_actor_id uuid default null)
returns table(id uuid, ip_address text, reason text, appeal_contact text, created_at timestamptz,
              expires_at timestamptz, lifted_at timestamptz, status text)
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := private.require_owner_actor(p_actor_id);
begin
  insert into private.security_access_log(actor_id,action) values(actor,'list_bans');
  return query
    select b.id, host(b.ip_address), b.reason, b.appeal_contact, b.created_at, b.expires_at, b.lifted_at,
      case when b.lifted_at is not null then 'lifted'
           when b.expires_at is not null and b.expires_at <= now() then 'expired'
           else 'active' end
    from private.ip_bans b order by b.created_at desc limit 500;
end;
$$;
revoke all on function public.owner_list_ip_bans(uuid) from public, anon;
grant execute on function public.owner_list_ip_bans(uuid) to authenticated, service_role;

create or replace function public.owner_create_ip_ban(
  p_ip text, p_reason text, p_appeal_contact text, p_expires_at timestamptz,
  p_ack_shared_network boolean, p_actor_id uuid default null, p_request_ip text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  parsed_ip inet;
  current_ip inet;
  actor uuid := private.require_owner_actor(p_actor_id);
  new_ban_id uuid;
begin
  if p_ack_shared_network is distinct from true then raise exception 'Confirm that an IP ban can affect a shared network'; end if;
  if p_ip is null or btrim(p_ip) = '' then raise exception 'A single IP address is required'; end if;
  if char_length(btrim(coalesce(p_reason,''))) not between 5 and 500 then raise exception 'Reason must be 5 to 500 characters'; end if;
  if char_length(btrim(coalesce(p_appeal_contact,''))) not between 3 and 200 then raise exception 'Appeal contact is required (3 to 200 characters)'; end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'Expiry must be in the future'; end if;
  begin
    parsed_ip := btrim(p_ip)::inet;
  exception when invalid_text_representation or null_value_not_allowed then
    raise exception 'Enter a valid IPv4 or IPv6 host address';
  end;
  if masklen(parsed_ip) <> (case when family(parsed_ip) = 4 then 32 else 128 end) then
    raise exception 'CIDR ranges are not supported; enter one host address';
  end if;
  if auth.role() = 'service_role' then
    if p_request_ip is null or btrim(p_request_ip) = '' then raise exception 'Trusted request IP is required'; end if;
    begin current_ip := p_request_ip::inet;
    exception when invalid_text_representation or null_value_not_allowed then raise exception 'Trusted request IP is required'; end;
    if masklen(current_ip) <> (case when family(current_ip) = 4 then 32 else 128 end) then raise exception 'A single request IP is required'; end if;
  else
    current_ip := private.request_client_ip();
  end if;
  if current_ip is not null and current_ip = parsed_ip then
    raise exception 'You cannot ban the IP address of this OWNER connection';
  end if;
  if exists(select 1 from private.ip_bans b where b.ip_address=parsed_ip and b.lifted_at is null and (b.expires_at is null or b.expires_at > now())) then
    raise exception 'An active ban already exists for this IP';
  end if;
  insert into private.ip_bans(ip_address,reason,appeal_contact,created_by,expires_at)
    values(parsed_ip,btrim(p_reason),btrim(p_appeal_contact),actor,p_expires_at)
    returning id into new_ban_id;
  insert into private.security_access_log(actor_id,action,ban_id) values(actor,'create_ban',new_ban_id);
  return new_ban_id;
end;
$$;
revoke all on function public.owner_create_ip_ban(text,text,text,timestamptz,boolean,uuid,text) from public, anon;
grant execute on function public.owner_create_ip_ban(text,text,text,timestamptz,boolean,uuid,text) to authenticated, service_role;

create or replace function public.owner_lift_ip_ban(p_ban_id uuid, p_actor_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := private.require_owner_actor(p_actor_id);
begin
  update private.ip_bans set lifted_by=actor, lifted_at=now()
    where id=p_ban_id and lifted_at is null and (expires_at is null or expires_at > now());
  if not found then raise exception 'Active IP ban not found'; end if;
  insert into private.security_access_log(actor_id,action,ban_id) values(actor,'lift_ban',p_ban_id);
end;
$$;
revoke all on function public.owner_lift_ip_ban(uuid,uuid) from public, anon;
grant execute on function public.owner_lift_ip_ban(uuid,uuid) to authenticated, service_role;

create or replace function public.owner_list_security_audit(p_actor_id uuid default null)
returns table(id bigint, actor_username text, action text, ban_id uuid, occurred_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := private.require_owner_actor(p_actor_id);
begin
  return query
    select l.id, coalesce(p.username,'(deleted account)'), l.action, l.ban_id, l.occurred_at
    from private.security_access_log l left join public.profiles p on p.id=l.actor_id
    order by l.occurred_at desc limit 100;
  insert into private.security_access_log(actor_id,action) values(actor,'list_audit');
end;
$$;
revoke all on function public.owner_list_security_audit(uuid) from public, anon;
grant execute on function public.owner_list_security_audit(uuid) to authenticated, service_role;

-- Lets the already-authenticated admin-user-action function assign roles
-- without making an internal REST request that loses the original client IP.
create or replace function public.set_account_role_as_actor(p_actor_id uuid, target_user uuid, new_role text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare actor_role text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  select r.role into actor_role from public.account_roles r join public.profiles p on p.id=r.user_id
    where r.user_id=p_actor_id and p.account_status='active';
  if actor_role is null or actor_role not in ('OWNER','ADMIN') then raise exception 'Not authorized'; end if;
  if new_role not in ('USER','MODERATOR','ADMIN') then raise exception 'Invalid role'; end if;
  if exists(select 1 from public.account_roles where user_id=target_user and role='OWNER') then raise exception 'Owner role is protected'; end if;
  if actor_role='ADMIN' and new_role='ADMIN' then raise exception 'Admin cannot assign ADMIN'; end if;
  insert into public.account_roles(user_id,role,assigned_by) values(target_user,new_role,p_actor_id)
    on conflict(user_id) do update set role=excluded.role,assigned_by=excluded.assigned_by,created_at=now();
end;
$$;
revoke all on function public.set_account_role_as_actor(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.set_account_role_as_actor(uuid,uuid,text) to service_role;

-- PostgREST hook: applies to all REST table/view/RPC requests before RLS.
create or replace function public.enforce_ip_ban()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  client_ip inet := private.request_client_ip();
  has_any_active_ban boolean;
  ban_reason text;
  appeal text;
  expires timestamptz;
begin
  if auth.role() = 'service_role' then return; end if;
  select exists(select 1 from private.ip_bans b where b.lifted_at is null and (b.expires_at is null or b.expires_at > now())) into has_any_active_ban;
  if not has_any_active_ban then return; end if;
  if client_ip is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code','ip_check_unavailable','message','IP security check is unavailable','details','The request did not include the trusted proxy client address.','hint','Contact the site owner for help.')::text,
      detail = json_build_object('status',503)::text;
  end if;
  select b.reason,b.appeal_contact,b.expires_at into ban_reason,appeal,expires
    from private.ip_bans b where b.ip_address=client_ip and b.lifted_at is null
      and (b.expires_at is null or b.expires_at > now()) order by b.created_at desc limit 1;
  if found then
    raise sqlstate 'PGRST' using
      message = json_build_object('code','IP_BANNED','message','Access blocked for this IP','details',json_build_object('reason',ban_reason,'appeal_contact',appeal,'expires_at',expires),'hint','Contact the appeal address if you believe this is a mistake.')::text,
      detail = json_build_object('status',403)::text;
  end if;
end;
$$;
revoke all on function public.enforce_ip_ban() from public;
grant execute on function public.enforce_ip_ban() to anon, authenticated, service_role;

-- This setting affects Supabase PostgREST requests only (not Auth, Storage,
-- Realtime, or Edge Function ingress). Install only after validating headers.
do $$
declare existing_hook text;
begin
  select split_part(cfg.setting,'=',2) into existing_hook
  from pg_db_role_setting s
  cross join lateral unnest(s.setconfig) as cfg(setting)
  where s.setrole='authenticator'::regrole
    and cfg.setting like 'pgrst.db_pre_request=%'
    and (s.setdatabase=0 or s.setdatabase=(select oid from pg_database where datname=current_database()))
  order by s.setdatabase desc
  limit 1;
  if existing_hook is not null and existing_hook <> 'public.enforce_ip_ban' then
    raise exception 'A different PostgREST pre-request hook is already configured (%). Integrate public.enforce_ip_ban() into it before applying this migration.', existing_hook;
  end if;
  execute 'alter role authenticator set pgrst.db_pre_request = ''public.enforce_ip_ban''';
end;
$$;
notify pgrst, 'reload config';
