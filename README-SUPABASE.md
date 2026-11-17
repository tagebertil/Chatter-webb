# CHATTER: Supabase setup

## Connect the frontend

1. In Supabase, create/open the project and copy its **Project URL** and public **Publishable key**. Never copy a Secret or `service_role` key into the frontend.
2. Copy `.env.example` to `.env` in the project root and set:

   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_your-public-key
   ```

   The app keeps the variable name `VITE_SUPABASE_ANON_KEY` for compatibility; the value can be the current Publishable key. `.env` is ignored by Git. Restart Vite after editing.

## Apply database migrations and deploy functions

Follow [README-ACCOUNT-ROLES.md](README-ACCOUNT-ROLES.md) for the non-destructive migration order, public sign-up setting, Edge Function deployment, and OWNER promotion on the first successful Carl login. Do not rerun migrations already applied in Supabase. Existing data is retained; existing accounts receive the `USER` role and keep their current credentials.

The application uses username and password, Supabase Auth, RLS, and the `username-auth` and `admin-user-action` Edge Functions. Users do not need an email address. Internal Auth identifiers are created and kept server-side; the account screen does not display them. The frontend only receives the public Publishable key.

## OWNER IP Security Center

The owner IP ban feature is in `supabase/migrations/202611170001_owner_ip_security_center.sql`. Review and run it once in Supabase SQL Editor after the existing migrations, then deploy `username-auth`, `admin-user-action`, and `security-center` with JWT verification enabled for the latter two. The migration installs a PostgREST `db_pre_request` hook using the platform-injected `cf-connecting-ip` header. It detects a different existing hook and aborts rather than overwriting it; if one exists, merge `public.enforce_ip_ban()` into that hook and preserve both checks. It does not change users or roles. Ban records and access logs live in an unexposed `private` schema; only OWNER-checked RPCs can read or mutate them. Every ban requires a reason, an appeal contact, confirmation of shared-network risk, and exactly one IPv4/IPv6 host address (no CIDR ranges). The current OWNER connection cannot ban its own address.

Enforcement scope is deliberately limited and visible in the Security Center: the project uses a static Vite frontend with direct Supabase calls. This custom ban list is checked for CHATTER username login/signup, `admin-user-action`, the new `security-center` function, and every Supabase PostgREST request via the pre-request hook. Supabase Auth token/refresh/recovery endpoints, Storage, Realtime sockets, and Vercel's static-file delivery do not run through that hook. Vercel's request IP headers are only available inside Vercel Functions and are not a proxy for browser-to-Supabase calls; use Vercel Firewall/Trusted IPs separately if the website itself must be blocked. Do not claim this feature blocks those uncovered services. Confirm Supabase passes `cf-connecting-ip` to both Edge Functions and PostgREST before adding any ban; if active bans exist but a PostgREST request lacks that trusted header, the hook fails closed with 503 rather than bypassing the check.

## Notifications and calls

Review and apply `supabase/migrations/202611160002_notifications_calls.sql` in SQL Editor after the prior role/security migrations. It adds private notification preferences, per-room unread tracking, Web Push subscription storage, and call/session/signal tables with RLS and server-checked RPCs. It does not rewrite or delete current messages, users, or rooms. Do not apply it twice if already applied.

In CHATTER, open **Inställningar → Notiser** to choose in-app alerts, sound, and browser desktop notifications. The browser asks permission only when desktop alerts or Web Push are enabled. Web Push uses the public `VITE_WEB_PUSH_PUBLIC_KEY`; keep the matching VAPID private key exclusively in Supabase Edge Function secrets. The service worker and subscription storage are present, but notifications while the site is closed will not send until a server-side Web Push sender is implemented and deployed.

Calls use peer-to-peer WebRTC and authenticated Supabase Realtime signaling. Microphone/camera permission is requested when joining a call. Audio/video group calls use a mesh connection intended for small groups. The current client has a STUN fallback; some NAT/firewall combinations will fail until a TURN provider and short-lived TURN credentials are configured. No TURN or push secrets are embedded in the frontend.

## Run and build locally

```powershell
npm install
npm run dev
npm run build
```

Open the local URL shown by Vite, normally `http://localhost:5173`. Account creation, OWNER promotion, and protected admin operations will work only after the migration and Edge Functions are deployed to the configured Supabase project.

## Deploy the frontend

1. Put the project in a private Git repository and ensure `.env` is excluded.
2. Configure the Vercel build command as `npm run build` and output directory as `dist`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as Vercel environment variables for each environment; these contain only the project URL and public Publishable key.
4. Redeploy after changing environment values. Apply the same Supabase migrations and Edge Function deployment to the production project before using accounts there.

## Current features

The app includes direct messages, friend requests, public and user-created rooms, profile editing, themes, reports, block controls, presence, and role-checked moderation. The admin page reads live Supabase data and exposes account creation/deletion, suspension, role management, room editing/deletion, report review, message moderation, block review, and OWNER-only settings. Role and account protections are enforced by database policies/functions and Edge Functions, not just by hiding controls.

## OWNER user IP lookup

The per-user **Visa IP** action requires `supabase/migrations/202611170002_owner_user_ip_lookup.sql`, run manually in Supabase SQL Editor after `202611170001_owner_ip_security_center.sql`. It creates a private latest-IP record table and service-role-only RPCs; it also extends the existing OWNER security audit with the looked-up account. Deploy the updated `username-auth` and `security-center` Edge Functions with the existing JWT configuration. `username-auth` records the trusted proxy IP after a successful sign-in or signup. Older accounts will show no recorded address until they sign in again after deployment. IP lookup is performed only through `security-center`; do not expose or query the private table from the frontend. Each valid lookup is written to the private security audit before the IP is returned.
