# HomeRentin Progress

_Last updated: 2026-12-20_

## Latest shipped

- **Shared facilities galleries**
  - Reusable one-at-a-time gallery and full-size lightbox with captions, arrows, dots, swipe and keyboard navigation.
  - Public property hero cycles shared-facility photos every 4 seconds with a slow fade, caption chip, arrows, counter, and full-size viewer.
  - Manager property details use the new shared-facilities gallery.
  - Uploaded shared-facility thumbnails in the property edit form open in the lightbox.
- **Public property page cleanup**
  - Centered HomeRentin logo header via `MiniSiteHeader`.
  - Captions sit on a dark background.
  - Removed the Sparkles / Users / Wallet icons from "About this property" and "Managed through HomeRentin".
- **Sourcer mini-site**
  - Uses the centered `MiniSiteHeader` and a wider responsive layout.
- **Earlier baseline (`f3bc6ef`)**
  - Admin property/room review, grouping, metrics, unified search, dynamic area filter, sourcer links, digit-free usernames, and HomeRentin-routed tenant contact.

## Verification

- ESLint on touched files: passed.
- Production build (`npm run build`): passed.
- Runtime check on the deployed Netlify site: pending.

## Key files

- `src/components/SharedFacilityLightbox.tsx`
- `src/components/SharedFacilitiesGallery.tsx`
- `src/components/MiniSiteHeader.tsx`
- `src/components/PropertyFormModal.tsx`
- `src/pages/PropertyPage.tsx`
- `src/pages/ManagerDashboard.tsx`
- `src/pages/HustlerPage.tsx`

## Open items

- Verify the deployed public property hero, manager gallery, and property-form lightbox after Netlify deploys `main`.
