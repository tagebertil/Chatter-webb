-- Aggregate staff dashboard data and a private, non-IP administrative audit.
create table if not exists private.admin_action_events (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check(char_length(action) between 2 and 64),
  entity_type text not null check(char_length(entity_type) between 2 and 32),
  entity_id uuid,
  target_user_id uuid,
  created_at timestamptz not null default now()
);
alter table private.admin_action_events enable row level security;
revoke all on private.admin_action_events from public, anon, authenticated, service_role;
create index if not exists admin_action_events_recent_idx on private.admin_action_events(created_at desc);

create or replace function private.capture_admin_action()
returns trigger language plpgsql security definer set search_path=''
as $$
declare actor uuid:=auth.uid(); actor_role text; entity uuid; target uuid; action_name text;
begin
  if actor is null then return coalesce(new,old); end if;
  select role into actor_role from public.account_roles where user_id=actor;
  if actor_role is null or actor_role not in ('OWNER','ADMIN','MODERATOR') then return coalesce(new,old); end if;
  if tg_table_name='account_roles' then
    target:=coalesce(new.user_id,old.user_id); entity:=target; action_name:=case when tg_op='INSERT' then 'role_assigned' else 'role_changed' end;
  elsif tg_table_name='profiles' then
    if tg_op<>'UPDATE' or old.account_status is not distinct from new.account_status then return new; end if;
    target:=new.id; entity:=new.id; action_name:='account_status_changed';
  elsif tg_table_name='reports' then
    if tg_op<>'UPDATE' or old.status is not distinct from new.status then return new; end if;
    target:=new.reported_user_id; entity:=new.id; action_name:='report_status_changed';
  elsif tg_table_name='chat_rooms' then
    entity:=case when tg_op='DELETE' then old.id else new.id end;
    action_name:=case when tg_op='DELETE' then 'room_deleted' else 'room_updated' end;
  elsif tg_table_name='messages' then
    if tg_op<>'DELETE' then return new; end if;
    entity:=old.id; target:=old.sender_id; action_name:='message_deleted';
  elsif tg_table_name='system_settings' then
    entity:=null; action_name:='system_setting_changed';
  else return coalesce(new,old);
  end if;
  insert into private.admin_action_events(actor_id,action,entity_type,entity_id,target_user_id)
    values(actor,action_name,tg_table_name,entity,target);
  return coalesce(new,old);
end;
$$;
revoke all on function private.capture_admin_action() from public, anon, authenticated, service_role;
create trigger admin_audit_role after insert or update on public.account_roles for each row execute function private.capture_admin_action();
create trigger admin_audit_profile_status after update of account_status on public.profiles for each row execute function private.capture_admin_action();
create trigger admin_audit_report after update of status on public.reports for each row execute function private.capture_admin_action();
create trigger admin_audit_room after update or delete on public.chat_rooms for each row execute function private.capture_admin_action();
create trigger admin_audit_message_delete after delete on public.messages for each row execute function private.capture_admin_action();
create trigger admin_audit_system_settings after insert or update or delete on public.system_settings for each row execute function private.capture_admin_action();

create or replace function public.record_admin_action(p_actor_id uuid,p_action text,p_entity_type text,p_entity_id uuid,p_target_user_id uuid default null)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.role() is distinct from 'service_role' or p_action not in ('user_created','user_deleted')
    or p_entity_type<>'user' or not exists(select 1 from public.account_roles r join public.profiles p on p.id=r.user_id
      where r.user_id=p_actor_id and r.role in ('OWNER','ADMIN') and p.account_status='active') then
    raise exception 'Not authorized';
  end if;
  insert into private.admin_action_events(actor_id,action,entity_type,entity_id,target_user_id)
    values(p_actor_id,p_action,p_entity_type,p_entity_id,p_target_user_id);
end;
$$;
revoke all on function public.record_admin_action(uuid,text,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.record_admin_action(uuid,text,text,uuid,uuid) to service_role;

create or replace function public.get_admin_dashboard_summary()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare actor_role text; result jsonb;
begin
  select r.role into actor_role from public.account_roles r join public.profiles p on p.id=r.user_id
    where r.user_id=auth.uid() and p.account_status='active' and r.role in ('OWNER','ADMIN','MODERATOR');
  if actor_role is null then raise exception 'Not authorized'; end if;
  select jsonb_build_object(
    'total_users',(select count(*) from public.profiles),
    'active_users',(select count(*) from public.profiles where account_status='active'),
    'new_users_24h',(select count(*) from public.profiles where created_at>now()-interval '24 hours'),
    'new_users_7d',(select count(*) from public.profiles where created_at>now()-interval '7 days'),
    'messages',(select count(*) from public.messages),
    'rooms',(select count(*) from public.chat_rooms),
    'completed_calls',(select count(*) from public.call_sessions where status='ended'),
    'pending_reports',(select count(*) from public.reports where status='pending'),
    'registrations',(select coalesce(jsonb_agg(jsonb_build_object('date',to_char(day,'YYYY-MM-DD'),'count',total) order by day),'[]'::jsonb)
      from (select day::date as day,count(p.id)::integer as total from generate_series(current_date-6,current_date,interval '1 day') as dates(day)
        left join public.profiles p on p.created_at>=day and p.created_at<day+interval '1 day' group by day) daily),
    'admin_events',case when actor_role in ('OWNER','ADMIN') then (select coalesce(jsonb_agg(jsonb_build_object(
      'action',e.action,'entity_type',e.entity_type,'entity_id',e.entity_id,'actor',coalesce(a.username,'deleted account'),
      'target',coalesce(t.username,'—'),'created_at',e.created_at) order by e.created_at desc),'[]'::jsonb)
      from (select * from private.admin_action_events order by created_at desc limit 15) e
      left join public.profiles a on a.id=e.actor_id left join public.profiles t on t.id=e.target_user_id) else '[]'::jsonb end,
    'moderation_events',(select coalesce(jsonb_agg(jsonb_build_object('username',coalesce(p.username,'deleted account'),
      'created_at',m.created_at) order by m.created_at desc),'[]'::jsonb) from
      (select user_id,created_at from private.content_moderation_events order by created_at desc limit 15) m
      left join public.profiles p on p.id=m.user_id)
  ) into result;
  return result;
end;
$$;
revoke all on function public.get_admin_dashboard_summary() from public, anon;
grant execute on function public.get_admin_dashboard_summary() to authenticated;
