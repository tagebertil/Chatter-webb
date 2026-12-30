-- Store only the latest IP seen for an account. This is a private, OWNER-only
-- lookup source populated by username-auth from its trusted proxy header.
create table if not exists private.user_ip_records (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  ip_address inet not null,
  recorded_at timestamptz not null default now()
);
alter table private.user_ip_records enable row level security;
revoke all on private.user_ip_records from public, anon, authenticated, service_role;

alter table private.security_access_log
  add column if not exists subject_user_id uuid references public.profiles(id) on delete set null;
alter table private.security_access_log drop constraint if exists security_access_log_action_check;
alter table private.security_access_log add constraint security_access_log_action_check
  check (action in ('list_bans','list_audit','create_ban','lift_ban','lookup_user_ip'));

create or replace function public.security_record_user_ip(p_user_id uuid, p_client_ip text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare parsed_ip inet;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  if p_user_id is null or p_client_ip is null or btrim(p_client_ip) = '' then
    raise exception 'User id and server-derived IP are required';
  end if;
  begin parsed_ip := btrim(p_client_ip)::inet;
  exception when invalid_text_representation or null_value_not_allowed then raise exception 'Invalid IP address'; end;
  if masklen(parsed_ip) <> (case when family(parsed_ip) = 4 then 32 else 128 end) then
    raise exception 'A single IP address is required';
  end if;
  if not exists(select 1 from public.profiles where id=p_user_id) then raise exception 'User not found'; end if;
  insert into private.user_ip_records(user_id,ip_address,recorded_at)
    values(p_user_id,parsed_ip,now())
    on conflict(user_id) do update set ip_address=excluded.ip_address,recorded_at=excluded.recorded_at;
end;
$$;
revoke all on function public.security_record_user_ip(uuid,text) from public, anon, authenticated;
grant execute on function public.security_record_user_ip(uuid,text) to service_role;

create or replace function public.owner_lookup_user_ip(p_actor_id uuid, p_target_user uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  target_ip inet;
  target_recorded_at timestamptz;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  if p_actor_id is null or p_target_user is null or not exists (
    select 1 from public.account_roles r join public.profiles p on p.id=r.user_id
    where r.user_id=p_actor_id and r.role='OWNER' and p.account_status='active'
  ) then raise exception 'Not authorized'; end if;
  if not exists(select 1 from public.profiles where id=p_target_user) then raise exception 'User not found'; end if;
  insert into private.security_access_log(actor_id,action,subject_user_id)
    values(p_actor_id,'lookup_user_ip',p_target_user);
  select ip_address,recorded_at into target_ip,target_recorded_at
    from private.user_ip_records where user_id=p_target_user;
  return jsonb_build_object('ip_address',case when target_ip is null then null else host(target_ip) end,
                            'recorded_at',target_recorded_at);
end;
$$;
revoke all on function public.owner_lookup_user_ip(uuid,uuid) from public, anon, authenticated;
grant execute on function public.owner_lookup_user_ip(uuid,uuid) to service_role;

drop function public.owner_list_security_audit(uuid);
create function public.owner_list_security_audit(p_actor_id uuid default null)
returns table(id bigint, actor_username text, action text, ban_id uuid, subject_username text, occurred_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := private.require_owner_actor(p_actor_id);
begin
  return query
    select l.id, coalesce(actor_profile.username,'(deleted account)'), l.action, l.ban_id,
      coalesce(subject_profile.username,'—'), l.occurred_at
    from private.security_access_log l
    left join public.profiles actor_profile on actor_profile.id=l.actor_id
    left join public.profiles subject_profile on subject_profile.id=l.subject_user_id
    order by l.occurred_at desc limit 100;
  insert into private.security_access_log(actor_id,action) values(actor,'list_audit');
end;
$$;
revoke all on function public.owner_list_security_audit(uuid) from public, anon;
grant execute on function public.owner_list_security_audit(uuid) to authenticated, service_role;
notify pgrst, 'reload schema';
