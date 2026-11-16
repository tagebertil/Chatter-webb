-- Tighten RPC execution and staff access to private messages and block lists.
-- This migration changes permissions only; it does not alter or delete data.

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- The helper may only answer questions about a relationship involving its caller.
create or replace function public.is_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and (a = auth.uid() or b = auth.uid())
    and exists (
      select 1 from public.blocked_users
      where blocker_id = a and blocked_id = b
    );
$$;

revoke execute on function public.is_conversation_member(uuid) from public, anon;
revoke execute on function public.start_direct_conversation(uuid) from public, anon;
revoke execute on function public.accept_friend_request(uuid) from public, anon;
revoke execute on function public.join_room(uuid) from public, anon;
revoke execute on function public.leave_room(uuid) from public, anon;
revoke execute on function public.is_blocked(uuid, uuid) from public, anon;
revoke execute on function public.message_rate_ok() from public, anon;
revoke execute on function public.get_unread_counts() from public, anon;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.start_direct_conversation(uuid) to authenticated;
grant execute on function public.accept_friend_request(uuid) to authenticated;
grant execute on function public.join_room(uuid) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.is_blocked(uuid, uuid) to authenticated;
grant execute on function public.message_rate_ok() to authenticated;
grant execute on function public.get_unread_counts() to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- Staff may moderate public room messages and private messages that were reported.
create or replace function public.is_message_reported(target_message uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_any_role(array['OWNER','ADMIN','MODERATOR'])
    and exists (
      select 1 from public.reports r where r.message_id = target_message
    );
$$;
revoke all on function public.is_message_reported(uuid) from public, anon;
grant execute on function public.is_message_reported(uuid) to authenticated;

drop policy if exists messages_moderator_read on public.messages;
create policy messages_moderator_read on public.messages
  for select to authenticated
  using (
    public.has_any_role(array['OWNER','ADMIN','MODERATOR'])
    and (room_id is not null or public.is_message_reported(id))
  );

drop policy if exists messages_moderator_delete on public.messages;
create policy messages_moderator_delete on public.messages
  for delete to authenticated
  using (
    public.has_any_role(array['OWNER','ADMIN'])
    and (room_id is not null or public.is_message_reported(id))
  );

-- A report tied to a message must reference a message the reporter can read,
-- and its reported user (when present) must be that message's sender.
drop policy if exists reports_send on public.reports;
create policy reports_send on public.reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and (reported_user_id is null or reported_user_id <> auth.uid())
    and (
      message_id is null
      or exists (
        select 1 from public.messages m
        where m.id = reports.message_id
          and (reports.reported_user_id is null or m.sender_id = reports.reported_user_id)
      )
    )
  );

-- Block relationships are private to their owners and OWNER/ADMIN staff.
drop policy if exists blocks_moderator_read on public.blocked_users;
create policy blocks_admin_read on public.blocked_users
  for select to authenticated
  using (public.has_any_role(array['OWNER','ADMIN']));
