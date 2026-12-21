# VIOLET

A dark, single-screen landing site built with the Next.js App Router, TypeScript, and Tailwind CSS. The wordmark is custom SVG; the metallic rotor is a lightweight, pre-rendered WebP, so the site does not need WebGL or remote fonts.

The chrome mark is used in the navbar ([`public/violet-mark.webp`](public/violet-mark.webp)) and as the app icon ([`src/app/icon.png`](src/app/icon.png)). A transparent, flat-color version of the five-blade mark is available at [`public/violet-pinwheel.svg`](public/violet-pinwheel.svg) for custom chrome/material treatments.

## Run locally

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). To verify a release, run `npm run build`, `npm run typecheck`, and `npm run lint`. Use `npm start` to serve the production build locally.

## Prepare for launch

Replace the `[PLACEHOLDER]` entries in [`src/lib/violet.ts`](src/lib/violet.ts):

| Field | What to set |
| --- | --- |
| `violet.pitch` | Final one-line product pitch |
| `violet.version` | Public release or build version |
| `violet.downloadUrl` | Public HTTPS link to the download page or customer portal |
| `editions[].name` | Display names for the CS2, Deadlock and both-games editions |
| `licenses[].name` | Access lengths (1 week, 2 weeks, and 1 month) |
| `licenses[].price` | Display price for each access length, per edition |
| `licenses[].checkoutUrl.normal` | Hosted HTTPS checkout link for each CS2 access length |
| `licenses[].checkoutUrl.pro` | Hosted HTTPS checkout link for each Deadlock access length |
| `licenses[].checkoutUrl.both` | Hosted HTTPS checkout link for each both-games access length |

Checkout opens the selected edition and access length’s hosted page when its link is set. The site does not collect payment details or provision licenses. Use a customer portal link if downloads require authentication, and never put provider secrets in `src/lib/violet.ts`.

## Deploy

Import the project in Vercel with the **Next.js** framework preset. The default build and output settings work without a `vercel.json`. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the Vercel project's environment variables before the first deploy; accounts and the live radar need them. Do not add `.env.local` to git.

## Live radar

VIOLET can send live player positions to a small web radar:

- The game sender calls `POST /api/radar/push` with `{ room, state }`. The shape and limits are in [`src/lib/radar/validate.ts`](src/lib/radar/validate.ts).
- The route stamps the server time and forwards the snapshot to a Supabase Realtime broadcast channel (`radar:<room>`, event `state`).
- Viewers open `/radar/<room>` and subscribe to that channel with the public Supabase key ([`src/components/radar-room.tsx`](src/components/radar-room.tsx)).
- Radar images are in `public/radar/`; world-to-pixel data per map is in [`src/lib/radar/maps.ts`](src/lib/radar/maps.ts).
- It needs the same `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as the rest of the site, in `.env.local` and in Vercel. `SUPABASE_SERVICE_ROLE_KEY` is optional.

Room codes are 6–16 lowercase letters or digits and work as the share key. The sender uses `https://violet-eosin.vercel.app/radar/<room>` as the share link.

Share links on a room subdomain: `https://<room>.violet-eosin.vercel.app` cannot work because Vercel owns `vercel.app` and does not allow wildcard subdomains there. If you connect your own domain to the Vercel project (for example `violet.gg`), add the wildcard domain `*.violet.gg` in Vercel and set `RADAR_BASE_DOMAIN=violet.gg`. `https://<room>.violet.gg` then serves `/radar/<room>` (rewrite in [`src/proxy.ts`](src/proxy.ts)).

## Config sharing

The game client can upload a settings file and get a short code back:

- Upload: `POST /api/config` with `{ "config": { ... } }`. The reply is `{ "code": "ab12cd34" }` (8 lowercase letters or digits).
- Download: `GET /api/config?code=ab12cd34`. The reply is `{ "config": { ... } }`.
- Rows are stored in the `shared_configs` table ([`supabase/schema.sql`](supabase/schema.sql)) and expire after 30 days. Run the schema file in Supabase before the first upload.
- The route works with the same keys as the live radar. It uses `SUPABASE_SERVICE_ROLE_KEY` when set, otherwise `NEXT_PUBLIC_SUPABASE_ANON_KEY` plus the row-level security policies on `shared_configs`.
- `proxy.ts` skips `/api/config`, because the game client has no browser session.

## Loader build downloads

The VIOLET loader downloads the DLL after its Twinkeys license check passes:

- Request: `POST /api/builds/download` with `{ "license_key": "VLT-...", "device_id": "...", "product": "cs2" | "deadlock" }`.
- The route checks the key and device with Twinkeys (`/api/v1/validate`), checks that the key's plan includes that game (CS2, Deadlock, or Both), then returns a short-lived signed link (5 minutes) for the newest build in the private `builds` bucket.
- It needs `SUPABASE_SERVICE_ROLE_KEY` (the Supabase `service_role` key) in Vercel and in `.env.local`. This key is server-only: never prefix it with `NEXT_PUBLIC_`.
- `proxy.ts` skips `/api/builds`, because the loader has no browser session.
- Optional: set `TWINKEYS_URL` to point the license check at another host. The default is `https://twinkeys.vercel.app`.
