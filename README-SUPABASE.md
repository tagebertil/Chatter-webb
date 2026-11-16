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
