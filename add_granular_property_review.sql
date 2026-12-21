-- HomeRentin: granular admin review of property-owner/sourcer edits.
--
-- An approved property page keeps serving its live columns publicly. Owner
-- edits are staged per part:
--   * details_pending          JSONB object of changed detail fields only
--   * rules_pending            proposed rules text
--   * shared_images_pending    proposed shared-facility photo array
--
-- Admins can resolve each part (or each detail field / photo) independently.
-- properties.pending_review is always derived from whether any pending part
-- still differs from the live version.
--
-- Run this once in the Supabase SQL editor (or via the Management API).
-- Safe to run more than once.

BEGIN;

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS details_pending JSONB;

COMMENT ON COLUMN public.properties.details_pending IS
  'Pending property detail edits awaiting admin approval. Stores only changed keys from name, location, distance_from_campus, time_from_campus and description.';

CREATE OR REPLACE FUNCTION public.sync_property_pending_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_details JSONB;
BEGIN
  -- Unapproved property pages hold their initial submission in the live
  -- columns. Pending-edit staging only applies after the page is approved.
  IF NOT COALESCE(NEW.verification, false) THEN
    NEW.rules_pending := NULL;
    NEW.shared_images_pending := NULL;
    NEW.details_pending := NULL;
    NEW.pending_review := false;
    RETURN NEW;
  END IF;

  -- Drop pending values that already match the live version.
  IF NEW.rules_pending IS NOT NULL
     AND NEW.rules_pending IS NOT DISTINCT FROM NEW.rules THEN
    NEW.rules_pending := NULL;
  END IF;

  IF NEW.details_pending IS NOT NULL THEN
    IF jsonb_typeof(NEW.details_pending) <> 'object' THEN
      NEW.details_pending := NULL;
    ELSE
      SELECT NULLIF(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      INTO v_details
      FROM jsonb_each(NEW.details_pending) e
      WHERE e.key IN (
          'name',
          'location',
          'distance_from_campus',
          'time_from_campus',
          'description'
        )
        AND jsonb_typeof(e.value) = 'string'
        AND (e.value #>> '{}') IS DISTINCT FROM COALESCE(to_jsonb(NEW) ->> e.key, '');
      NEW.details_pending := v_details;
    END IF;
  END IF;

  IF NEW.shared_images_pending IS NOT NULL
     AND NEW.shared_images_pending IS NOT DISTINCT FROM COALESCE(NEW.shared_images, '[]'::jsonb) THEN
    NEW.shared_images_pending := NULL;
  END IF;

  NEW.pending_review :=
    NEW.rules_pending IS NOT NULL
    OR NEW.details_pending IS NOT NULL
    OR (
      NEW.shared_images_pending IS NOT NULL
      AND NEW.shared_images_pending IS DISTINCT FROM COALESCE(NEW.shared_images, '[]'::jsonb)
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS properties_sync_pending_review ON public.properties;

CREATE TRIGGER properties_sync_pending_review
BEFORE INSERT OR UPDATE ON public.properties
FOR EACH ROW EXECUTE FUNCTION public.sync_property_pending_review();

-- Normalize existing rows and recompute pending_review through the trigger.
UPDATE public.properties SET updated_at = updated_at;

NOTIFY pgrst, 'reload schema';

COMMIT;
