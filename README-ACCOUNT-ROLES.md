# CHATTER accounts and roles

## Existing data

Migration `202611140001_roles_and_moderation.sql` adds account status, role, moderation, settings, and registration-rate-limit data without deleting Auth users, profiles, messages, rooms, or memberships. Existing profiles are assigned `USER` and active status; their passwords and Auth email identifiers remain unchanged.

New accounts use a private `.invalid` Auth identifier created server-side. The login form only asks for username and password. Supabase Auth verifies the password. On the first successful login for the existing `Carl` account, `username-auth` asks a service-only database function to assign `OWNER`, but only if no OWNER is already present. A username by itself cannot grant the role, and public registration plus CHATTER's admin account-creation flow reserve `Carl`.

## Supabase setup

1. Check migration history and the existing tables before applying SQL. Apply only migrations not already run, in this order: `202611130001_chatter_core.sql`, `202611130002_user_created_rooms.sql`, `202611140001_roles_and_moderation.sql`, `202611140002_owner_login_promotion.sql`, `202611160001_security_hardening.sql`, `202611160002_notifications_calls.sql`. Do not rerun an applied migration. If the first five have already been applied, apply only `202611160002`. Existing accounts retain their credentials and data; existing profiles become `USER`.
2. In Supabase Authentication settings, disable public sign-ups. New accounts are created by the `username-auth` Edge Function with Supabase Auth's Admin API.
3. Authenticate and link the Supabase CLI, then deploy from the project root:

   ```powershell
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase functions deploy username-auth --no-verify-jwt
   npx supabase functions deploy admin-user-action
   ```

4. Sign in as `Carl` through the ordinary login form. If its Auth account exists and its password is correct, the backend assigns OWNER on first login and the app opens `admin.html` automatically.

The frontend reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `.env`; the latter is the public Publishable key. `.env` is ignored by Git. Supabase injects server-side secret keys into Edge Functions; never place them in frontend code.

## First OWNER provisioning

The migrations deliberately do not create an Auth account or password. Provision the reserved first account through the trusted Supabase Dashboard Auth user-management screen; do not use CHATTER's public registration form and do not insert directly into `auth.users` or `account_roles`.

1. In Supabase SQL Editor, check that there is no existing OWNER before starting:

   ```sql
   select p.username, r.role
   from public.account_roles r
   join public.profiles p on p.id = r.user_id
   where r.role = 'OWNER';
   ```

   The first-Carl bootstrap works only when this returns no rows. If it returns an account, stop and decide how that existing owner should be handled before proceeding.

2. In Supabase Dashboard, open **Authentication → Users** and add one user with:
   - Email/internal Auth identifier: `carl@accounts.chatter.invalid`
   - Password: enter the intended password directly in the Dashboard; do not put it in CHATTER source, `.env`, SQL, or Codex.
   - Email confirmation: mark it confirmed/auto-confirmed. This is a private synthetic identifier and no confirmation email should be needed.

   The final `handle_new_user` trigger takes the username from Auth metadata when present, or from the email's local part otherwise. Thus this identifier creates the reserved username `carl`; if the Dashboard offers user metadata, `username: carl` and `display_name: Carl` may also be set. The trigger creates the profile and an initial `USER` role. It does not set OWNER based on a submitted username.

3. Verify that Auth created the profile and initial role:

   ```sql
   select u.id, p.username, p.account_status, r.role
   from auth.users u
   left join public.profiles p on p.id = u.id
   left join public.account_roles r on r.user_id = u.id
   where lower(u.email) = 'carl@accounts.chatter.invalid';
   ```

   Expect one row with `username = carl`, `account_status = active`, and `role = USER`. If the row is absent or fields differ, stop and inspect the Auth trigger/migrations instead of creating another user.

4. Sign in through CHATTER's ordinary username/password form using `Carl` and the password entered in the Dashboard. The deployed `username-auth` function verifies the password with Supabase Auth, then calls `bootstrap_owner_role` using its server-side service key. The RPC is executable only by `service_role`; it assigns OWNER only to the active `carl` profile and only if no OWNER exists. On success, the function returns `OWNER` and CHATTER opens `admin.html`.

5. Verify the result with the same SQL query above. It should now show `role = OWNER`. The public form continues to reject `Carl` registration case-insensitively.

The synthetic `.invalid` identifier is internal and is not displayed to CHATTER users. Never put a service-role/secret key in frontend code or `.env`; no extra key or installation field is needed for this flow.

## Authorization

- Supabase Auth owns password hashing and sessions.
- `account_roles` is protected by RLS. Only the service-only first-login path may assign `OWNER`; OWNER cannot be demoted or deleted through CHATTER.
- `ADMIN` cannot assign `ADMIN` or affect OWNER. `MODERATOR` cannot change roles or system settings. Role changes, suspension, moderation, room management, and the room-creation setting are enforced by database functions and policies.
- Staff can moderate messages in public rooms and private messages attached to a report; moderators cannot enumerate users' global block lists. RPC helpers are not executable by anonymous callers.
- Public registration is limited to six attempts per client IP per hour. The rate-limit key is an HMAC fingerprint; the raw IP is not stored.

The local build can be tested without writing to the remote project. Actual login promotion and the admin panel require the migration and both Edge Functions to be deployed first. Confirm the migration state in Supabase before running SQL; local files cannot reveal remote deployment state.

## Login troubleshooting

If the UI reports `NOT_FOUND` or a `FunctionsFetchError`, confirm that `username-auth` is deployed to the same Supabase project whose URL is in `.env`, then redeploy it with `npx supabase functions deploy username-auth --no-verify-jwt`. A gateway `NOT_FOUND` happens before the function starts, so there will be no invocation log for that request. Hosted Supabase Edge Functions receive `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`, and `SUPABASE_SECRET_KEYS` from Supabase; do not copy a secret/service key into the frontend or add it to Vite `.env`.
