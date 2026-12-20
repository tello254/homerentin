# HomeRentin Progress

_Last updated: 2026-12-20_

## Latest shipped

- **Locked account niches (DB-enforced)**
  - Added `users.manager_role` (`sourcer` | `owner`) with a CHECK constraint, one-time backfill, `BEFORE UPDATE` lock trigger, and `set_manager_role` RPC.
  - Backfill: existing property owners (e.g. `moses xavier`) → `owner`; accounts with no properties/sourced rooms stay unset and choose once in Manager.
  - Chooser copy now states the choice is permanent and one account is allowed per device; dashboard header shows a lock badge and no longer has a “Switch to …” button.
  - Account page shows the locked role badge; `/u/:username` sends owner accounts to their `/manager/:username` portfolio.
- **One identity per device (best-effort)**
  - Client computes and caches a SHA-256 device fingerprint; only the hash is sent to Supabase.
  - Added `device_locks` (RLS enabled, grants revoked from `anon`/`authenticated`), `claim_device` RPC, and new `create_user(..., p_device_hash)`.
  - Sign-up blocks a device already linked to another account; sign-in claims the device and rejects a conflicting account. Fingerprint/claim failures are best-effort and never lock out a valid login.
  - Legacy 4-argument `create_user` calls remain compatible through the default argument; frontend keeps migration-pending fallbacks.
- **Shareable manager, property and room links**
  - New public portfolio page `/manager/:username` lists only verified properties with at least one verified vacant room, with cover photo, vacant count, room types, starting price, and a Share page button.
  - Manager Dashboard: portfolio share card for property managers, sourced-listings share card for sourcers, Share property / Copy link actions on property cards, Share button on live rooms, and Share in the property details dialog.
  - Property page hero has a Share button; room page header has a Share room button. Uses Web Share API with clipboard fallback.
- **Public property room filters**
  - “Available rooms” now has room-type chips derived from present types plus price bands (Under KES 5,000 / KES 5,000–10,000 / Over KES 10,000), filtered count, Clear filters, and a no-match state.
- **Manager Dashboard layout fix**
  - Statistical cards no longer overlap the green header in sourcer or property-manager views (header `pb-6`, stat grid in an `mt-5` container).
- **Shared facilities galleries (previous release `f96c680`)**
  - Reusable one-at-a-time gallery and full-size lightbox with captions, arrows, dots, swipe and keyboard navigation.
  - Public property hero cycles shared-facility photos every 4 seconds with a slow fade, caption chip, arrows, counter, and full-size viewer.
  - Manager property details use the new shared-facilities gallery.
  - Uploaded shared-facility thumbnails in the property edit form open in the lightbox.
- **Public property page cleanup (previous release)**
  - Centered HomeRentin logo header via `MiniSiteHeader`.
  - Captions sit on a dark background.
  - Removed the Sparkles / Users / Wallet icons from "About this property" and "Managed through HomeRentin".
- **Sourcer mini-site (previous release)**
  - Uses the centered `MiniSiteHeader` and a wider responsive layout.
- **Earlier baseline (`f3bc6ef`)**
  - Admin property/room review, grouping, metrics, unified search, dynamic area filter, sourcer links, digit-free usernames, and HomeRentin-routed tenant contact.

## Database migration

- `add_manager_roles_and_device_locks.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-20 via the Management API.
- Backfill result: `moses xavier` → `owner`; the other 4 accounts remain `NULL` until they choose.
- New RPCs: `set_manager_role`, `claim_device`, and 5-argument `create_user` (old 4-argument overload dropped; 4 named args still resolve via `p_device_hash` default).
- PostgREST schema cache reload requested with `NOTIFY pgrst`; live OpenAPI shows `manager_role`, `device_locks`, and the new RPC signatures.

## Verification

- `npx tsc --noEmit`: passed.
- `npm run build`: passed; SEO generator found 10 verified rooms, 1 property, and wrote 18 URLs.
- ESLint on touched files: no new issues; pre-existing `no-explicit-any` errors remain in `App.tsx`, `AuthPage.tsx`, `useSupabase.ts`, `supabase.ts`, and `Index.tsx`.
- Live RPC verification (temporary accounts cleaned up afterward; 7 groups passed):
  - owner role idempotent; owner→sourcer, invalid role, and missing user rejected;
  - DB trigger blocks direct REST owner→sourcer update;
  - `create_user` links device and rejects duplicate-device signup;
  - `device_locks` populated and anon cannot read it directly;
  - `claim_device` idempotent, rejects another account's device, rejects invalid hashes, skips empty hashes;
  - first role choice locks both sourcer and owner accounts, with trigger blocking direct change;
  - legacy 4-arg `create_user` still works and first-login claim links the device.
  - Post-cleanup database state: 5 users, 0 device locks.
- Share/fingerprint helper tests: 7 Web Share/clipboard/cancel/fallback cases plus SHA-256 fingerprint caching passed.
- Runtime browser smoke test: not run yet (no Chromium/Playwright on device).
- Netlify deploy: live for commit `2c4dcfa`; new app shell `assets/index-CdydiN8K.js` is serving. `/`, `/manager/moses%20xavier`, `/u/moses%20xavier`, `/room/0321344`, `/property/save-ways-apartments`, and `/sitemap.xml` return 200, and deployed chunks contain the new feature strings. Pre-existing `/room/...` and `/property/...` URLs 301 to trailing-slash prerendered pages.

## Key files

- `add_manager_roles_and_device_locks.sql`
- `src/lib/deviceFingerprint.ts`
- `src/lib/share.ts`
- `src/lib/supabase.ts`
- `src/hooks/useSupabase.ts`
- `src/components/AuthPage.tsx`
- `src/components/AccountPage.tsx`
- `src/pages/ManagerDashboard.tsx`
- `src/pages/ManagerPage.tsx`
- `src/pages/PropertyPage.tsx`
- `src/pages/RoomPage.tsx`
- `src/pages/HustlerPage.tsx`
- `src/App.tsx`
- `src/components/SharedFacilityLightbox.tsx`
- `src/components/SharedFacilitiesGallery.tsx`
- `src/components/MiniSiteHeader.tsx`
- `src/components/PropertyFormModal.tsx`

## Open items

- Smoke test the deployed Netlify build on a phone: property room filters, manager dashboard stat cards, share sheets, `/manager/:username`, niche chooser locking, and the device gate.
- Optional cleanup of pre-existing `no-explicit-any` ESLint errors in older code.
