-- Stories, message tools, and private activity notifications.
-- Applies only additive schema and policy changes; does not rewrite user data.

alter table public.messages
  add column if not exists reply_to uuid references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists pinned_at timestamptz,
  add column if not exists pinned_by uuid references public.profiles(id) on delete set null;
create index if not exists messages_reply_to_idx on public.messages(reply_to) where reply_to is not null;
create index if not exists messages_pinned_idx on public.messages(pinned_at desc) where pinned_at is not null;

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','👍','😂','🎉','🔥','👏')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from public, anon, authenticated;
grant select, insert, delete on public.message_reactions to authenticated;
create policy message_reactions_read on public.message_reactions for select to authenticated
  using (public.is_account_active() and exists(select 1 from public.messages m where m.id=message_id));
create policy message_reactions_add on public.message_reactions for insert to authenticated
  with check (user_id=auth.uid() and public.is_account_active() and exists(select 1 from public.messages m where m.id=message_id));
create policy message_reactions_remove on public.message_reactions for delete to authenticated
  using (user_id=auth.uid() and public.is_account_active());

create policy messages_edit_own on public.messages for update to authenticated
  using (sender_id=auth.uid() and public.is_account_active())
  with check (sender_id=auth.uid() and public.is_account_active());
create policy messages_delete_own on public.messages for delete to authenticated
  using (sender_id=auth.uid() and public.is_account_active());
grant update(body) on public.messages to authenticated;
grant delete on public.messages to authenticated;

create or replace function private.validate_message_reply_and_moderate()
returns trigger language plpgsql security definer set search_path=''
as $$
declare parent public.messages;
begin
  if new.reply_to is not null then
    select * into parent from public.messages where id=new.reply_to;
    if not found or parent.conversation_id is distinct from new.conversation_id or parent.room_id is distinct from new.room_id then
      raise exception 'Reply target must be in the same conversation';
    end if;
  end if;
  if tg_op='UPDATE' and new.sender_id is distinct from old.sender_id then raise exception 'Message sender cannot be changed'; end if;
  if private.chatter_has_blocked_language(new.body) then
    new.body := '[Meddelandet togs bort av CHATTERs moderering]';
    new.moderation_removed := true;
  else
    new.moderation_removed := false;
  end if;
  if tg_op='UPDATE' and new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end;
$$;
revoke all on function private.validate_message_reply_and_moderate() from public, anon, authenticated, service_role;
drop trigger if exists chatter_redact_blocked_message on public.messages;
drop trigger if exists chatter_validate_message_reply on public.messages;
create trigger chatter_validate_message_reply
before insert or update of reply_to, body on public.messages
for each row execute function private.validate_message_reply_and_moderate();

create or replace function private.record_blocked_message()
returns trigger language plpgsql security definer set search_path=''
as $$
declare recent_count integer;
begin
  if not new.moderation_removed then return new; end if;
  insert into private.content_moderation_events(user_id,message_id,rule_code)
    values(new.sender_id,new.id,'blocked_language');
  select count(*) into recent_count from private.content_moderation_events
    where user_id=new.sender_id and created_at>now()-interval '24 hours';
  if recent_count>=3 then update public.profiles set account_status='suspended',updated_at=now()
    where id=new.sender_id and account_status='active'; end if;
  return new;
end;
$$;
revoke all on function private.record_blocked_message() from public, anon, authenticated, service_role;
drop trigger if exists chatter_record_blocked_message on public.messages;
create trigger chatter_record_blocked_message after insert or update of body on public.messages
for each row execute function private.record_blocked_message();

create or replace function public.set_message_pinned(target_message uuid, pin_message boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare item public.messages;
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  select * into item from public.messages where id=target_message;
  if not found then raise exception 'Message not found'; end if;
  if item.conversation_id is not null then
    if not public.is_conversation_member(item.conversation_id) or exists(
      select 1 from public.conversation_participants cp where cp.conversation_id=item.conversation_id
        and cp.user_id<>auth.uid() and (public.is_blocked(auth.uid(),cp.user_id) or public.is_blocked(cp.user_id,auth.uid()))
    ) then raise exception 'Not authorized'; end if;
  elsif not exists(select 1 from public.room_members rm where rm.room_id=item.room_id and rm.user_id=auth.uid()) then
    raise exception 'Not authorized';
  end if;
  update public.messages set pinned_at=case when pin_message then now() else null end,
    pinned_by=case when pin_message then auth.uid() else null end where id=target_message;
end;
$$;
revoke all on function public.set_message_pinned(uuid,boolean) from public, anon;
grant execute on function public.set_message_pinned(uuid,boolean) to authenticated;

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('image','video')),
  media_path text not null unique,
  caption text not null default '' check (char_length(caption)<=180),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '24 hours')
);
create index if not exists stories_user_expiry_idx on public.stories(user_id,expires_at desc);
alter table public.stories enable row level security;
revoke all on public.stories from public, anon, authenticated;
grant select, delete on public.stories to authenticated;
grant insert(user_id,media_type,media_path,caption) on public.stories to authenticated;
create policy stories_read_friends on public.stories for select to authenticated
  using (public.is_account_active() and expires_at>now() and
    (user_id=auth.uid() or exists(select 1 from public.friendships f where f.user_id=auth.uid() and f.friend_id=stories.user_id)));
create policy stories_create_own on public.stories for insert to authenticated
  with check (user_id=auth.uid() and public.is_account_active() and expires_at>now()
    and expires_at<=now()+interval '24 hours'
    and media_path like auth.uid()::text||'/%'
    and exists(select 1 from storage.objects o where o.bucket_id='stories' and o.name=media_path));
create policy stories_delete_own on public.stories for delete to authenticated
  using (user_id=auth.uid() and public.is_account_active());

create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key(story_id,viewer_id)
);
create index if not exists story_views_viewer_idx on public.story_views(viewer_id,viewed_at desc);
alter table public.story_views enable row level security;
revoke all on public.story_views from public, anon, authenticated;
grant select on public.story_views to authenticated;
grant insert(story_id,viewer_id) on public.story_views to authenticated;
create policy story_views_read on public.story_views for select to authenticated using (
  public.is_account_active() and (viewer_id=auth.uid() or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()))
);
create policy story_views_add on public.story_views for insert to authenticated with check (
  viewer_id=auth.uid() and public.is_account_active() and exists(select 1 from public.stories s where s.id=story_id and s.expires_at>now()
    and s.user_id<>auth.uid() and exists(select 1 from public.friendships f where f.user_id=auth.uid() and f.friend_id=s.user_id))
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('stories','stories',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
on conflict(id) do nothing;
create policy story_media_upload_own on storage.objects for insert to authenticated
  with check (bucket_id='stories' and (storage.foldername(name))[1]=auth.uid()::text);
create policy story_media_read_friends on storage.objects for select to authenticated using (
  bucket_id='stories' and exists(select 1 from public.stories s where s.media_path=name and s.expires_at>now())
);
create policy story_media_delete_own on storage.objects for delete to authenticated
  using (bucket_id='stories' and (storage.foldername(name))[1]=auth.uid()::text);

alter table public.notification_preferences
  add column if not exists notification_topics jsonb not null default '{"friend_requests":true,"reactions":true,"mentions":true,"stories":true,"calls":true}'::jsonb;
create table if not exists public.activity_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null check(kind in ('friend_request','friend_accepted','reaction','mention','story','call')),
  entity_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists activity_notifications_inbox_idx on public.activity_notifications(recipient_id,created_at desc) where read_at is null;
alter table public.activity_notifications enable row level security;
revoke all on public.activity_notifications from public, anon, authenticated;
grant select, update(read_at), delete on public.activity_notifications to authenticated;
create policy activity_notifications_read_own on public.activity_notifications for select to authenticated
  using (recipient_id=auth.uid() and public.is_account_active());
create policy activity_notifications_update_own on public.activity_notifications for update to authenticated
  using (recipient_id=auth.uid() and public.is_account_active())
  with check (recipient_id=auth.uid() and public.is_account_active());
create policy activity_notifications_delete_own on public.activity_notifications for delete to authenticated
  using (recipient_id=auth.uid() and public.is_account_active());

create or replace function public.save_notification_topics(topics jsonb)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() or jsonb_typeof(topics)<>'object'
    or (topics - array['friend_requests','reactions','mentions','stories','calls'])<>'{}'::jsonb then
    raise exception 'Invalid notification settings';
  end if;
  insert into public.notification_preferences(user_id,notification_topics)
    values(auth.uid(),topics) on conflict(user_id) do update set notification_topics=excluded.notification_topics,updated_at=now();
end;
$$;
revoke all on function public.save_notification_topics(jsonb) from public, anon;
grant execute on function public.save_notification_topics(jsonb) to authenticated;

create or replace function private.activity_topic_enabled(target_user uuid, target_topic text)
returns boolean language sql stable security definer set search_path=''
as $$
  select coalesce((select (notification_topics->>target_topic)::boolean from public.notification_preferences where user_id=target_user),true);
$$;
revoke all on function private.activity_topic_enabled(uuid,text) from public, anon, authenticated, service_role;

create or replace function private.queue_activity_notification(target_user uuid, target_actor uuid, target_kind text, target_entity uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare topic text;
begin
  if target_user is null or target_user=target_actor or not exists(select 1 from public.profiles where id=target_user and account_status='active') then return; end if;
  topic:=case target_kind when 'friend_request' then 'friend_requests' when 'friend_accepted' then 'friend_requests' when 'reaction' then 'reactions' when 'mention' then 'mentions' when 'story' then 'stories' when 'call' then 'calls' else null end;
  if topic is null or not private.activity_topic_enabled(target_user,topic) then return; end if;
  insert into public.activity_notifications(recipient_id,actor_id,kind,entity_id) values(target_user,target_actor,target_kind,target_entity);
end;
$$;
revoke all on function private.queue_activity_notification(uuid,uuid,text,uuid) from public, anon, authenticated, service_role;

create or replace function private.activity_friend_request()
returns trigger language plpgsql security definer set search_path=''
as $$ begin
  if tg_op='INSERT' and new.status='pending' then perform private.queue_activity_notification(new.receiver_id,new.sender_id,'friend_request',new.id);
  elsif tg_op='UPDATE' and old.status is distinct from new.status and new.status='accepted' then perform private.queue_activity_notification(new.sender_id,new.receiver_id,'friend_accepted',new.id); end if;
  return new;
end; $$;
revoke all on function private.activity_friend_request() from public, anon, authenticated, service_role;
create trigger activity_friend_request after insert or update of status on public.friend_requests for each row execute function private.activity_friend_request();

create or replace function private.activity_message_mentions()
returns trigger language plpgsql security definer set search_path=''
as $$
declare person record;
begin
  if new.moderation_removed then return new; end if;
  for person in select p.id from public.profiles p where p.id<>new.sender_id and p.account_status='active'
    and lower(new.body) ~ ('(^|[^a-z0-9_])@'||p.username||'([^a-z0-9_]|$)')
    and ((new.room_id is not null and exists(select 1 from public.room_members rm where rm.room_id=new.room_id and rm.user_id=p.id))
      or (new.conversation_id is not null and exists(select 1 from public.conversation_participants cp where cp.conversation_id=new.conversation_id and cp.user_id=p.id)))
  loop perform private.queue_activity_notification(person.id,new.sender_id,'mention',new.id); end loop;
  return new;
end;
$$;
revoke all on function private.activity_message_mentions() from public, anon, authenticated, service_role;
create trigger activity_message_mentions after insert on public.messages for each row execute function private.activity_message_mentions();

create or replace function private.activity_message_reaction()
returns trigger language plpgsql security definer set search_path=''
as $$
declare recipient uuid;
begin
  select sender_id into recipient from public.messages where id=new.message_id;
  perform private.queue_activity_notification(recipient,new.user_id,'reaction',new.message_id);
  return new;
end;
$$;
revoke all on function private.activity_message_reaction() from public, anon, authenticated, service_role;
create trigger activity_message_reaction after insert on public.message_reactions for each row execute function private.activity_message_reaction();

create or replace function private.activity_story_posted()
returns trigger language plpgsql security definer set search_path=''
as $$
declare person record;
begin
  for person in select friend_id as id from public.friendships where user_id=new.user_id loop
    perform private.queue_activity_notification(person.id,new.user_id,'story',new.id);
  end loop;
  return new;
end;
$$;
revoke all on function private.activity_story_posted() from public, anon, authenticated, service_role;
create trigger activity_story_posted after insert on public.stories for each row execute function private.activity_story_posted();

create or replace function private.activity_call_change()
returns trigger language plpgsql security definer set search_path=''
as $$
declare creator uuid;
begin
  select created_by into creator from public.call_sessions where id=new.call_id;
  if tg_op='INSERT' and new.status='invited' then perform private.queue_activity_notification(new.user_id,creator,'call',new.call_id);
  elsif tg_op='UPDATE' and old.status is distinct from new.status and new.status in ('accepted','declined') then
    perform private.queue_activity_notification(creator,new.user_id,'call',new.call_id);
  end if;
  return new;
end;
$$;
revoke all on function private.activity_call_change() from public, anon, authenticated, service_role;
create trigger activity_call_change after insert or update of status on public.call_participants for each row execute function private.activity_call_change();

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_notifications') then
    alter publication supabase_realtime add table public.activity_notifications;
  end if;
end $$;
