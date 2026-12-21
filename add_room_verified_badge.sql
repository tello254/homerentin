-- HomeRentin: separate manual premium "Verified" badge from room approval.
--
-- Semantics:
--   * rooms.verification = admin approval / publication gate. Unchanged:
--     an approved, vacant room is live publicly; approval/relisting RPCs and
--     property review continue to use this column.
--   * rooms.is_verified = manually controlled premium Verified badge shown on
--     public room cards, modals, room pages and landing pages. Defaults to
--     false and is never set automatically by admin approval, manager edits,
--     status changes or relisting.
--
-- Existing approved rooms start with is_verified = false so the premium badge
-- is only added manually per room from the admin dashboard checkbox.
--
-- Safe to run more than once.

BEGIN;

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.rooms.verification IS
  'Admin approval / publication gate. Approved vacant rooms are live publicly. Does not control the premium Verified badge.';

COMMENT ON COLUMN public.rooms.is_verified IS
  'Manually controlled premium Verified badge shown publicly. Independent of admin approval (verification).';

-- Ask PostgREST to expose the new column immediately.
NOTIFY pgrst, 'reload schema';

COMMIT;
