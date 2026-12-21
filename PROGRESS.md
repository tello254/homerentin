# HomeRentin Progress

_Last updated: 2026-12-21_

## Latest shipped

- **Room availability lifecycle + delayed re-listing (DB-enforced)**
  - Approved rooms: taking a room off the site (occupied / pending / maintenance) is immediate. Returning an approved hidden room as vacant keeps it hidden and sets `go_live_at` 90–120 minutes in the future.
  - `set_room_status` and `manager_update_room` RPCs enforce these rules; `rooms_sync_go_live_at` trigger keeps schedules consistent on admin direct updates and preserves a pending schedule across non-status edits (e.g. title or price).
  - `pg_cron` job `homerentin-publish-room-relists` runs `publish_scheduled_room_relists()` every minute to promote due rooms to `vacant` / live.
  - Unapproved rooms cannot go live early; admin approval publishes a vacant approved room immediately.
- **Property Offline / Property not live status**
  - Live visibility unchanged: a room is live only when `verification = true && status = 'vacant'`; a property is live only when verified and it has at least one live room.
  - Shared `PropertyStatusBadge` shows `Pending` / `Offline` / `Live` (+ optional `Edits pending`). Public property page unavailable state explains `Property not live`.
  - Manager and admin dashboards show offline notices, live/available/unavailable/pending room stats, and scheduled re-list countdown/info.
- **Property page single Filters dropdown with dynamic price bands**
  - Room type and price range live behind one `Filters` button with an active-filter count badge; opening it shows a compact panel with both selectors, reducing vertical space on the property page.
  - Room type options come from types present in the property; price bands are derived from the actual uploaded room prices, split into up to three contiguous inclusive bands (exact label for a single price).
- **Available / Unavailable room wording**
  - Visible room status wording now uses `Available` / `Unavailable` instead of Vacant / Unoccupied / Occupied across the property and room pages, room cards and modals, room edit form, manager and admin dashboards, and portfolio pages.
  - Internal database status values (`vacant` / `occupied`) are unchanged.
- **Manager dashboard spacious property cards**
  - Main layout widened to `max-w-5xl`; properties render as responsive two-column cover-image cards with live/unavailable/pending stats and clear `Share property`, `Copy link`, and `Manage property` buttons.
  - Property details dialog shows status badge, share section, offline explanation, scheduled re-list info, and shared facilities.
  - Room cards show Live / Pending / Re-list scheduled / Hidden badges, countdowns, `Cancel re-list`, `Mark unavailable` / `Mark available`, with toasts matching the lifecycle rules.
  - Manager room edits go through `manager_update_room` and omit unchanged status; lifecycle hints explain immediate takedown and delayed re-list.
- **Previous release: locked account niches (DB-enforced)**
  - Added `users.manager_role` (`sourcer` | `owner`) with a CHECK constraint, one-time backfill, `BEFORE UPDATE` lock trigger, and `set_manager_role` RPC.
  - Backfill: existing property owners (e.g. `moses xavier`) → `owner`; accounts with no properties/sourced rooms stay unset and choose once in Manager.
  - Chooser copy now states the choice is permanent and one account is allowed per device; dashboard header shows a lock badge and no longer has a “Switch to …” button.
  - Account page shows the locked role badge; `/u/:username` sends owner accounts to their `/manager/:username` portfolio.
- **Previous release: one identity per device (best-effort)**
  - Client computes and caches a SHA-256 device fingerprint; only the hash is sent to Supabase.
  - Added `device_locks` (RLS enabled, grants revoked from `anon`/`authenticated`), `claim_device` RPC, and new `create_user(..., p_device_hash)`.
  - Sign-up blocks a device already linked to another account; sign-in claims the device and rejects a conflicting account. Fingerprint/claim failures are best-effort and never lock out a valid login.
  - Legacy 4-argument `create_user` calls remain compatible through the default argument; frontend keeps migration-pending fallbacks.
- **Previous release: shareable manager, property and room links**
  - New public portfolio page `/manager/:username` lists only verified properties with at least one verified vacant room, with cover photo, vacant count, room types, starting price, and a Share page button.
  - Manager Dashboard: portfolio share card for property managers, sourced-listings share card for sourcers, Share property / Copy link actions on property cards, Share button on live rooms, and Share in the property details dialog.
  - Property page hero has a Share button; room page header has a Share room button. Uses Web Share API with clipboard fallback.
- **Previous release: shared facilities galleries (`f96c680`)**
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

- `add_delayed_room_relisting.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-20 via the Management API.
  - Added `rooms.go_live_at` + partial index, `next_room_go_live_at()`, `set_room_status()`, `manager_update_room()`, `sync_room_go_live_at()` trigger, and `publish_scheduled_room_relists()`.
  - `pg_cron` job `homerentin-publish-room-relists` runs every minute; run history shows successful runs.
  - `NOTIFY pgrst` reloads the PostgREST schema cache.
- `add_manager_roles_and_device_locks.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-20 via the Management API.
- Backfill result: `moses xavier` → `owner`; the other 4 accounts remain `NULL` until they choose.
- New RPCs: `set_manager_role`, `claim_device`, and 5-argument `create_user` (old 4-argument overload dropped; 4 named args still resolve via `p_device_hash` default).
- PostgREST schema cache reload requested with `NOTIFY pgrst`; live OpenAPI shows `manager_role`, `device_locks`, and the new RPC signatures.

## Verification

- `./node_modules/.bin/tsc --noEmit`: passed.
- Pure helper tests (`roomFilters.ts`, `propertyStatus.ts`): all price-band, room-type, live/offline status, stats, countdown, and cover-image assertions passed.
- Live RPC lifecycle test (`test_relists.mjs`): all assertions passed with temp rows cleaned up — immediate approved takedown, 90–120 min relist schedule, repeat-tap schedule stability, cancel relist, due promotion, unverified → admin approval goes live immediately, manager field edit and title-only edit preserve schedule, saving vacant while scheduled keeps schedule, admin direct vacate/status changes clear schedule, non-status direct edit preserves schedule, public visibility filtering, invalid status rejection, unverified scheduled rows skipped by promotion.
- `npm run build`: passed; SEO generator found 11 verified rooms and 2 verified properties with active rooms, and wrote 20 URLs.
- Built bundle contains the combined `Filters` dropdown, `Filter rooms`, `Only available rooms are shown`, `Available` / `Unavailable`, `Mark available` / `Mark unavailable`, and `Property not live — no available approved room`; old `Unoccupied` / `Occupied` / `Mark occupied` / `Mark vacant` wording is absent from production assets.
- ESLint on touched files: no new issues; 9 pre-existing `no-explicit-any` errors remain in `RoomEditModal.tsx` and `supabase.ts`.
- Previous release live RPC verification (temporary accounts cleaned up afterward; 7 groups passed):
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
- Netlify deploy: live for commit `7519a53`; app shell `assets/index-lavhpy0t.js` with CSS `assets/index-BTV-uoRy.css` is serving. `/`, `/property/save-ways-apartments/`, `/room/0321344/`, `/manager/moses%20xavier`, and `/sitemap.xml` return 200, and the sitemap contains 20 URLs. Deployed chunks contain the updated UI: `PropertyPage-DvErQkd6.js` (`Open room filters`, `Filter rooms`, `Only available rooms are shown`), `Index-HMpRvqwm.js` (`Mark available`, `Mark unavailable`, `Unavailable / hidden`), `AdminDashboard-BSsKSYzF.js` (`Property not live — no available approved room`), plus `Available` / `Unavailable` in `RoomModal-C2rU1WsY.js`, `RoomPage-BLAeuVnt.js`, `ManagerPage-a3l9O6Ky.js`, and `HustlerPage-DW83-6dr.js`. Old `Unoccupied` / `Mark occupied` / `Mark vacant` strings are gone from production assets.

## Key files

- `add_delayed_room_relisting.sql`
- `add_manager_roles_and_device_locks.sql`
- `src/lib/roomFilters.ts`
- `src/lib/propertyStatus.ts`
- `src/components/PropertyStatusBadge.tsx`
- `src/lib/deviceFingerprint.ts`
- `src/lib/share.ts`
- `src/lib/supabase.ts`
- `src/hooks/useSupabase.ts`
- `src/components/RoomEditModal.tsx`
- `src/components/RoomCard.tsx`
- `src/components/RoomModal.tsx`
- `src/components/AuthPage.tsx`
- `src/components/AccountPage.tsx`
- `src/pages/ManagerDashboard.tsx`
- `src/pages/AdminDashboard.tsx`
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

- Smoke test the deployed Netlify build on a phone: property room dropdown filters and dynamic price bands, manager dashboard property cards, room occupancy/re-list countdown and cancel actions, offline property status, share sheets, `/manager/:username`, niche chooser locking, and the device gate.
- Optional cleanup of pre-existing `no-explicit-any` ESLint errors in older code.
