# HomeRentin Progress

_Last updated: 2026-12-21_

## Latest shipped

- **Manual premium Verified badge separated from room approval (`ba861f1`)**
  - `rooms.verification` remains the admin approval/publication gate: an approved, vacant room is live publicly, and the delayed re-list, property review and manager RPC rules still depend on it. Property-level `properties.verification` also remains property-page approval.
  - Added `rooms.is_verified BOOLEAN NOT NULL DEFAULT FALSE` for the manually controlled premium Verified badge. It is never set automatically by approval, manager edits, status changes or relisting, and does not change visibility or approval. Existing approved rooms start unchecked (`is_verified = false`) and are verified manually per room.
  - Every admin room card now has a `Verified (premium badge)` checkbox that updates only `is_verified`, with optimistic state update and rollback on failure. Property review modal room rows also include the checkbox. Touching the checkbox does not open the edit modal or start drag/swipe.
  - Admin approval (`Approve` in cards/property review) sets only `verification: true`. The old card badge for approval now reads `Approved` (or `Pending approval`), separate from the checkbox.
  - Admin Verified/Unverified metric cards and pages now count/filter `is_verified`; pending-first ordering, drag cross-group guard, `Pending approval` counts and approval actions still use `verification`.
  - Admin room edit modal shows separate `Approved (public)` and `Verified badge` switches with helper copy. Manager mode hides both (`hideAdminToggles`) and `manager_update_room` ignores both fields.
  - Public Verified badges on `RoomCard`, `RoomModal`, `RoomPage` and landing-page cards now require `is_verified`; public listing visibility still requires approval + `vacant`. Landing/portfolio copy that claimed all listings were verified now uses checked/available/listings wording.
  - Current live DB: 14 rooms (all approved and available, 6 independent + 8 inside properties), `is_verified = true` for 0 and false for 14. Current overview page counts: Total 14, Available 14, Apartments 2, Verified 0, Unverified 14, Properties 2, Single rooms 8, Bedsitters 4.
- **Admin dashboard: 8 swipeable metric pages (`d4f09b8`)**
  - Replaced the old Rooms/Properties tabs, metric-card eye toggles, and “Show all hidden categories” button with one page per metric card: Total rooms, Available, Apartments, Verified, Unverified, Properties, Single rooms, Bedsitters.
  - Each page opens by tapping its overview card (active card highlighted), using Previous/Next buttons, or swiping horizontally; vertical scrolling stays intact and the drag-vs-swipe guards remain.
  - Room-metric pages now list every matching room, including independent rooms and rooms inside properties. Card totals and page lists use the same predicate in `src/lib/adminDashboard.ts`, so they always match. Room cards show `Independent room` or `Inside {property name}` (fallback `Inside a property`), with the `Sourced` badge retained.
  - Search matches rooms by title, room ID, phone, or property name; property search also matches rooms inside that property. Search still locks drag reordering, and switching pages keeps the current search.
  - Drag reordering works on all room pages. The new pure helper moves a dragged room within the visible metric subset while keeping hidden rooms in their existing relative order, preserves pending-first ordering, and rejects moves across the pending/approved boundary.
  - Properties page keeps pending-first property cards, granular pending-edit breakdowns, `Review details & rooms` / `Review pending edits`, `Approve property`, and `View page`. Mixed pending/approved room lists show the pending-first notice; empty and search states use metric-page wording.
  - At the time of `d4f09b8`, live overview/page contents were: Total rooms 14 (6 independent + 8 inside properties), Available 14, Apartments 1, Verified 14, Unverified 0, Properties 2, Single rooms 8, Bedsitters 5. Apartments 1 + Single rooms 8 + Bedsitters 5 = 14 Total rooms (there are currently no studio or shared rooms).
  - Metric meanings at that time: Total rooms = every room row; Available = rooms with status `vacant`; Verified = rooms with `verification = true`. Superseded by `ba861f1`: Verified/Unverified now use the premium `is_verified` badge, while Total/Available/Apartments/Single/Bedsitters predicates are unchanged.
- **Previous: Admin Overview card update (`ff9805d`)**
  - Replaced the `Unavailable` metric card with an `Apartments` card showing rooms with `room_type = 'apartment'`.
  - Its eye toggle hides apartments from the independent-rooms list, matching the Single rooms and Bedsitters cards; the old occupied-status card toggle was removed. Superseded by the 8-page redesign in `d4f09b8`.
  - Current live overview totals: Apartments 1 + Single rooms 8 + Bedsitters 5 = 14 Total rooms.
- **Granular admin review of property edits + separate Rooms/Properties admin pages (`feaf1cd`)**
  - Approved property pages keep serving the live columns publicly. Owner/sourcer edits are staged in `details_pending` (sparse JSONB of changed keys), `rules_pending`, and `shared_images_pending`; saving values back to the live version clears those pending parts.
  - Admin review modal (`PropertyReviewModal`) resolves each part independently: per-detail and all-detail Accept/Decline with previous (red) vs proposed (green) values; rules shown previous (red) vs proposed (green) with an editable proposed-rules textarea before Accept or Decline; added photos (Accept/Revoke), removed live photos (Accept removal/Keep image), caption changes (Accept/Decline), and unchanged photos listed separately.
  - Images are diffed by URL: order-only changes and whitespace-only caption differences are ignored. `shared_images_pending = null` means no photo proposal, while `[]` means removal of all live photos. Fully resolved image parts normalize `shared_images_pending` to `null` and derive `pending_review` from the remaining parts.
  - Unverified properties still write initial submissions directly to live columns and clear pending staging; `approveProperty` supports initial approval or one-step promotion of all pending parts.
  - Admin dashboard now has swipeable Rooms / Properties pages below the metric cards: Rooms shows independent rooms only (`property_id = null`), Properties shows property pages with their own rooms, and pending rooms/properties/edits appear before approved/settled ones. Drag reordering for independent rooms is blocked across pending/approved groups, while search/filtering is active, and from triggering page swipes.
  - Manager dashboard cards and property dialog show a pending-edit breakdown and explain that approved-property edits stay staged for admin review while the live page and rooms remain live; saved-edit toast copy distinguishes approved edits from initial submissions.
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

- `add_room_verified_badge.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-21 via the Management API.
  - Added `rooms.is_verified BOOLEAN NOT NULL DEFAULT FALSE` with comments distinguishing it from `rooms.verification` (approval gate). `NOTIFY pgrst, 'reload schema'` applied; REST returns the column and all 14 existing rooms have `is_verified = false`.
- `add_granular_property_review.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-21 via the Management API.
  - Added `properties.details_pending JSONB` and `BEFORE INSERT OR UPDATE` trigger `properties_sync_pending_review` (`sync_property_pending_review()`): clears pending staging for unverified properties, strips detail keys equal to live values, clears pending rules equal to live rules, clears raw image arrays identical to live images, and derives `pending_review` from the remaining pending parts.
  - Existing live rows normalized: `rules_pending` cleared, `details_pending = null`, and both properties keep `pending_review = true` from pending image diffs (2 pending vs 5 live images for `blessed-apartments`, 2 vs 4 for `save-ways-apartments`).
- `add_delayed_room_relisting.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-20 via the Management API.
  - Added `rooms.go_live_at` + partial index, `next_room_go_live_at()`, `set_room_status()`, `manager_update_room()`, `sync_room_go_live_at()` trigger, and `publish_scheduled_room_relists()`.
  - `pg_cron` job `homerentin-publish-room-relists` runs every minute; run history shows successful runs.
  - `NOTIFY pgrst` reloads the PostgREST schema cache.
- `add_manager_roles_and_device_locks.sql` applied to Supabase project `cmeqhzuagqjqamgmbutx` on 2026-12-20 via the Management API.
- Backfill result: `moses xavier` → `owner`; the other 4 accounts remain `NULL` until they choose.
- New RPCs: `set_manager_role`, `claim_device`, and 5-argument `create_user` (old 4-argument overload dropped; 4 named args still resolve via `p_device_hash` default).
- PostgREST schema cache reload requested with `NOTIFY pgrst`; live OpenAPI shows `manager_role`, `device_locks`, and the new RPC signatures.

## Verification

- `ba861f1` verification:
  - `./node_modules/.bin/tsc --noEmit`: passed.
  - ESLint on touched files: no new errors or warnings; pre-existing `no-explicit-any` errors remain in `RoomEditModal.tsx` and `supabase.ts` (plus existing hook/refresh warnings in `LandingPage.tsx`/`Seo.tsx`).
  - Pure helper tests: `test_admin_dashboard.mjs` updated for `is_verified` and passed (Verified/Unverified now use the premium badge independent of approval; pending-first reorder guard still uses approval); `test_property_changes.mjs`, `test_helpers.mjs` passed.
  - Live REST/RPC integration test `test_live_verified_badge.mjs`: 6 groups passed with both temp rooms deleted — new rooms default to `is_verified=false`; approval leaves badge false; admin PATCH toggles badge without changing approval; `manager_update_room` edits title but ignores `verification` and `is_verified`; `set_room_status` occupied/relist schedule preserves badge; pre-approval manual badge stays after later approval. Post-test DB state: 14 rooms, 14 approved/live, 0 with `is_verified=true`.
  - `npm run build`: passed; assets `index-BH1RDMxd.js`, `index-CLYcdeK1.css`, `AdminDashboard-D_IFQ9qK.js`, `Index-D0CJ_ilk.js`; SEO generator loaded 14 approved live rooms and 2 approved properties, regenerated 6 landing pages and 23 sitemap URLs with updated copy.
  - Netlify deploy live for `ba861f1`: shell references `assets/index-BH1RDMxd.js` and `assets/index-CLYcdeK1.css`; `/`, `/property/save-ways-apartments/`, `/room/0321344/`, `/manager/moses%20xavier`, `/sitemap.xml` and `/bedsitters-for-rent-in-kisii/` return 200; sitemap has 23 URLs. Deployed `AdminDashboard-D_IFQ9qK.js` contains the new checkbox/premium-badge copy, `is_verified`, and approval-only alert; removed old Verified/approved wording is absent. Live public chunks `RoomModal-DnObx2L7.js`, `LandingPage-BDZPFUwa.js`, `RoomPage-Cq2gBlks.js` contain `is_verified` usage.
- `d4f09b8` verification:
  - Pure helper tests (`roomFilters.ts`, `propertyStatus.ts`): all price-band, room-type, live/offline status, stats, countdown, and cover-image assertions passed.
  - Pure helper tests (`adminDashboard.ts`, `test_admin_dashboard.mjs`): 8-page order, room-metric matching predicates (total/available/apartments/verified/unverified/single/bedsitter), full-list reorder, filtered-subset reorder keeping hidden rooms in relative order, position reindex stability, and pending/approved cross-group move rejection all passed.
  - Pure helper tests (`propertyChanges.ts`, `test_property_changes.mjs`): staging/preserving fields, sparse pending detail filtering, rules diffing, image add/remove/caption diffing (URL-based, ignoring order and whitespace), per-item and whole-part accept/decline/revoke/keep, pending normalization and `pending_review` derivation, part independence, empty-array all-photo removal, summary formatting, and pending-first room/property sorting all passed.
  - Live REST/trigger integration tests against Supabase:
    - `test_live_review.mjs`: trigger normalization and staged/resolve flow passed with temp row cleaned up — unverified insert clears pending fields and forces `pending_review=false`; owner edits stage details/rules/photos without overwriting live columns; edited rules accepted with pending rules cleared; photo edits declined; details declined; `pending_review` cleared. SQL trigger checks also confirmed equal detail values filtered, equal rules cleared, and identical raw images cleared.
    - `test_relists.mjs` (previous release): all assertions passed with temp rows cleaned up — immediate approved takedown, 90–120 min relist schedule, repeat-tap schedule stability, cancel relist, due promotion, unverified → admin approval goes live immediately, manager field edit and title-only edit preserve schedule, saving vacant while scheduled keeps schedule, admin direct vacate/status changes clear schedule, non-status direct edit preserves schedule, public visibility filtering, invalid status rejection, unverified scheduled rows skipped by promotion.
  - `npm run build`: passed at that release (assets `index-BtDxVX8D.js`, `index-C1DeFKij.css`, `AdminDashboard-vIyUupSI.js`, `Index-D5AJf5oA.js`); SEO generator found 14 approved live rooms and 2 approved properties with active rooms, generated the landing pages, and wrote 23 sitemap URLs.
  - ESLint on touched files for `d4f09b8`: `src/pages/AdminDashboard.tsx` and `src/lib/adminDashboard.ts` clean. Pre-existing `no-explicit-any` errors remain in `supabase.ts` (4) and `RoomEditModal.tsx`.
  - Live page-count SQL check at that release: total 14, available 14, apartments 1, verified 14, unverified 0, single 8, bedsitter 5, properties 2, with 6 independent rooms and 8 property rooms.
  - Previous release checks: built bundle contained the combined `Filters` dropdown and Available/Unavailable wording; old `Unoccupied` / `Occupied` / `Mark occupied` / `Mark vacant` wording absent from production assets. Share/fingerprint helper tests: 7 Web Share/clipboard/cancel/fallback cases plus SHA-256 fingerprint caching passed.
  - Runtime browser smoke test: not run yet (no Chromium/Playwright on device).
  - Netlify deploy at that release: commit `d4f09b8` served app shell `assets/index-BtDxVX8D.js` with CSS `assets/index-C1DeFKij.css`; `/`, `/property/save-ways-apartments/`, `/room/0321344/`, `/manager/moses%20xavier`, and `/sitemap.xml` returned 200; the sitemap contained 23 URLs. Deployed `AdminDashboard-vIyUupSI.js` (157,824 bytes) contained all eight metric configs/labels and the new copy: `Tap a card to open its page`, `Swipe left or right to move between metric pages`, `Every room in the database, including rooms inside properties.`, `Rooms currently marked available, including rooms inside properties.`, `Independent room`, `Inside a property`, `No rooms on this page match`, `Previous page:`, and `Next page:`. Removed strings were absent from the live chunk: `Show all hidden categories`, `Hidden from list`, `Hide available rooms`, `Hide apartments`, `Hide verified rooms`, `Hide unverified rooms`, `Hide property pages`, `Hide single rooms`, `Hide bedsitters`, `Independent rooms only`, `Swipe left for Properties`, and `Swipe right for Rooms`. The granular review modal strings and properties page pending-edit actions remained in the bundle.
- Previous Netlify deploy (`ff9805d`): app shell `assets/index-KKlXg2DC.js` with CSS `assets/index-D3utuUTC.css`; verified at that release only.
- Previous release live RPC verification (temporary accounts cleaned up afterward; 7 groups passed):
  - owner role idempotent; owner→sourcer, invalid role, and missing user rejected;
  - DB trigger blocks direct REST owner→sourcer update;
  - `create_user` links device and rejects duplicate-device signup;
  - `device_locks` populated and anon cannot read it directly;
  - `claim_device` idempotent, rejects another account's device, rejects invalid hashes, skips empty hashes;
  - first role choice locks both sourcer and owner accounts, with trigger blocking direct change;
  - legacy 4-arg `create_user` still works and first-login claim links the device.
  - Post-cleanup database state: 5 users, 0 device locks.

## Key files

- `add_room_verified_badge.sql`
- `add_granular_property_review.sql`
- `add_delayed_room_relisting.sql`
- `add_manager_roles_and_device_locks.sql`
- `src/lib/propertyChanges.ts`
- `src/lib/adminDashboard.ts`
- `src/components/PropertyReviewModal.tsx`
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

- Decide which live approved rooms should receive the premium Verified badge: all 14 currently start unchecked, so the admin Verified page is empty until `Verified` is ticked per room (on room cards or inside property review).
- Smoke test the deployed Netlify build on a phone: Admin verified checkboxes on every room card, Verified/Unverified pages moving rooms as checkboxes change, approval not checking Verified, manual Verified badges on public room cards/modals/pages/landing pages, Admin 8 metric pages (tap cards, Previous/Next, horizontal swipe, active-card highlight, vertical scroll preserved, card numbers matching page contents, property-room context labels, pending-first notice, drag reorder on filtered pages and pending/approved guard, search filtering current page and property-name matches), confirm eye toggles and “Show all hidden categories” are gone, granular admin property review (details red/green, editable rules, per-photo accept/revoke/keep, caption review, part independence), manager pending breakdown/toasts, property room dropdown filters and dynamic price bands, manager dashboard property cards, room occupancy/re-list countdown and cancel actions, offline property status, share sheets, `/manager/:username`, niche chooser locking, and the device gate.
- Optional cleanup of pre-existing `no-explicit-any` ESLint errors in older code.
