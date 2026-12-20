-- HomeRentin: delayed re-listing for approved rooms and immediate takedown.
--
-- Public visibility rules:
--   * An approved (verified) room is visible publicly only while status='vacant'.
--   * Taking an approved room off the site (occupied / pending / maintenance)
--     happens immediately.
--   * Marking an approved, currently hidden room as vacant does not put it back
--     on the site immediately. go_live_at is set 90–120 minutes in the future
--     and a per-minute pg_cron job promotes it to vacant when due.
--   * An unapproved room can only become public after admin approval
--     (verification=true). Approval is immediate, so a vacant approved room
--     goes live immediately after the admin approves it.
--
-- Run this once in the Supabase SQL editor (or via the Management API).
-- Safe to run more than once.

BEGIN;

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS go_live_at TIMESTAMPTZ;

COMMENT ON COLUMN public.rooms.go_live_at IS
  'When a hidden approved room is scheduled to return as vacant (90-120 minutes after a manager relists it). NULL means no scheduled re-list.';

CREATE INDEX IF NOT EXISTS rooms_go_live_at_idx
  ON public.rooms (go_live_at)
  WHERE go_live_at IS NOT NULL;

-- Random wait between 90 and 120 minutes from now.
CREATE OR REPLACE FUNCTION public.next_room_go_live_at()
RETURNS TIMESTAMPTZ
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  SELECT now() + make_interval(secs => (5400 + floor(random() * 1801)::int));
$$;

-- Manager/admin status changes for a room.
-- Returns the updated room row (as a single-row table for PostgREST).
CREATE OR REPLACE FUNCTION public.set_room_status(
  p_room_id UUID,
  p_status TEXT
)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_status TEXT := lower(btrim(COALESCE(p_status, '')));
BEGIN
  IF v_status NOT IN ('vacant', 'occupied', 'pending', 'maintenance') THEN
    RAISE EXCEPTION 'Invalid room status: %', p_status
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT *
  INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Unapproved rooms are not public yet. Their status can change directly;
  -- admin approval will publish a vacant room immediately.
  IF NOT COALESCE(v_room.verification, false) THEN
    UPDATE public.rooms
    SET status = v_status, go_live_at = NULL
    WHERE id = p_room_id
    RETURNING * INTO v_room;

    RETURN NEXT v_room;
    RETURN;
  END IF;

  -- Taking an approved room off the public site is immediate. This also
  -- cancels any pending re-list date.
  IF v_status <> 'vacant' THEN
    UPDATE public.rooms
    SET status = v_status, go_live_at = NULL
    WHERE id = p_room_id
    RETURNING * INTO v_room;

    RETURN NEXT v_room;
    RETURN;
  END IF;

  -- Already live and unoccupied: nothing to schedule.
  IF v_room.status = 'vacant' THEN
    IF v_room.go_live_at IS NOT NULL THEN
      UPDATE public.rooms
      SET go_live_at = NULL
      WHERE id = p_room_id
      RETURNING * INTO v_room;
    END IF;

    RETURN NEXT v_room;
    RETURN;
  END IF;

  -- Already scheduled to return: keep the original time so repeated taps or
  -- edits cannot bypass the wait.
  IF v_room.go_live_at IS NOT NULL THEN
    IF v_room.go_live_at <= now() THEN
      UPDATE public.rooms
      SET status = 'vacant', go_live_at = NULL
      WHERE id = p_room_id
      RETURNING * INTO v_room;
    END IF;

    RETURN NEXT v_room;
    RETURN;
  END IF;

  -- Approved room returning to the site: hold it hidden for 90-120 minutes.
  UPDATE public.rooms
  SET go_live_at = public.next_room_go_live_at()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN NEXT v_room;
END;
$$;

-- Manager edit form for rooms. Non-status fields are saved, while any status
-- change goes through the same immediate-off / delayed-relist rules. Manager
-- requests cannot change verification, room_id, user_phone or position.
CREATE OR REPLACE FUNCTION public.manager_update_room(
  p_room_id UUID,
  p_changes JSONB
)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_changes JSONB := COALESCE(p_changes, '{}'::jsonb);
  v_has_status BOOLEAN := COALESCE(p_changes, '{}'::jsonb) ? 'status';
  v_status TEXT := lower(btrim(COALESCE(p_changes->>'status', '')));
BEGIN
  IF jsonb_typeof(v_changes) <> 'object' THEN
    RAISE EXCEPTION 'Room changes must be a JSON object.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_has_status AND v_status NOT IN ('vacant', 'occupied', 'pending', 'maintenance') THEN
    RAISE EXCEPTION 'Invalid room status: %', p_changes->>'status'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT *
  INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  UPDATE public.rooms
  SET
    title = CASE WHEN v_changes ? 'title' THEN v_changes->>'title' ELSE title END,
    price = CASE WHEN v_changes ? 'price' THEN (v_changes->>'price')::numeric ELSE price END,
    deposit = CASE WHEN v_changes ? 'deposit' THEN COALESCE((v_changes->>'deposit')::integer, 0) ELSE deposit END,
    time_from_campus = CASE WHEN v_changes ? 'time_from_campus' THEN v_changes->>'time_from_campus' ELSE time_from_campus END,
    distance_from_campus = CASE WHEN v_changes ? 'distance_from_campus' THEN v_changes->>'distance_from_campus' ELSE distance_from_campus END,
    room_type = CASE WHEN v_changes ? 'room_type' THEN v_changes->>'room_type' ELSE room_type END,
    location = CASE WHEN v_changes ? 'location' THEN COALESCE(v_changes->>'location', '') ELSE location END,
    payment_type = CASE WHEN v_changes ? 'payment_type' THEN v_changes->>'payment_type' ELSE payment_type END,
    floor = CASE WHEN v_changes ? 'floor' THEN COALESCE(v_changes->>'floor', '') ELSE floor END,
    interior_water_supply = CASE WHEN v_changes ? 'interior_water_supply' THEN COALESCE((v_changes->>'interior_water_supply')::boolean, false) ELSE interior_water_supply END,
    ceiling = CASE WHEN v_changes ? 'ceiling' THEN COALESCE((v_changes->>'ceiling')::boolean, false) ELSE ceiling END,
    size = CASE WHEN v_changes ? 'size' THEN COALESCE(v_changes->>'size', '') ELSE size END,
    sink = CASE WHEN v_changes ? 'sink' THEN COALESCE((v_changes->>'sink')::boolean, false) ELSE sink END,
    working_toilet = CASE WHEN v_changes ? 'working_toilet' THEN COALESCE((v_changes->>'working_toilet')::boolean, false) ELSE working_toilet END,
    flashable_toilets = CASE WHEN v_changes ? 'flashable_toilets' THEN COALESCE((v_changes->>'flashable_toilets')::boolean, false) ELSE flashable_toilets END,
    security_rating = CASE WHEN v_changes ? 'security_rating' THEN COALESCE((v_changes->>'security_rating')::integer, 3) ELSE security_rating END,
    wifi = CASE WHEN v_changes ? 'wifi' THEN COALESCE((v_changes->>'wifi')::boolean, false) ELSE wifi END,
    additional_info = CASE WHEN v_changes ? 'additional_info' THEN COALESCE(v_changes->>'additional_info', '') ELSE additional_info END,
    landlord_phone = CASE WHEN v_changes ? 'landlord_phone' THEN COALESCE(v_changes->>'landlord_phone', '') ELSE landlord_phone END,
    images = CASE
      WHEN v_changes ? 'images' AND jsonb_typeof(v_changes->'images') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(v_changes->'images'))
      ELSE images
    END,
    terms = CASE WHEN v_changes ? 'terms' THEN v_changes->>'terms' ELSE terms END,
    property_id = CASE WHEN v_changes ? 'property_id' THEN NULLIF(v_changes->>'property_id', '')::uuid ELSE property_id END,
    listing_source = CASE WHEN v_changes ? 'listing_source' THEN COALESCE(v_changes->>'listing_source', listing_source) ELSE listing_source END
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  IF v_has_status THEN
    SELECT *
    INTO v_room
    FROM public.set_room_status(p_room_id, v_status);
  END IF;

  RETURN NEXT v_room;
END;
$$;

-- Keep go_live_at consistent on direct updates (admin edits) that do not go
-- through set_room_status/manager_update_room. When a direct update changes
-- status or verification, or makes the room vacant/live, any existing re-list
-- schedule is cleared. Edits that leave status and verification untouched
-- (for example changing the price of a scheduled room) keep its schedule.
-- set_room_status changes go_live_at in the same statement, so the new value
-- is preserved here.
CREATE OR REPLACE FUNCTION public.sync_room_go_live_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.go_live_at IS NOT DISTINCT FROM OLD.go_live_at THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.verification IS DISTINCT FROM OLD.verification
       OR NEW.status = 'vacant'
       OR NOT COALESCE(NEW.verification, false) THEN
      NEW.go_live_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rooms_sync_go_live_at ON public.rooms;
CREATE TRIGGER rooms_sync_go_live_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_room_go_live_at();

-- Called every minute by pg_cron. Promotes due re-lists to vacant.
CREATE OR REPLACE FUNCTION public.publish_scheduled_room_relists()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  UPDATE public.rooms
  SET status = 'vacant', go_live_at = NULL
  WHERE go_live_at IS NOT NULL
    AND go_live_at <= now()
    AND COALESCE(verification, false) = true;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Internal helpers are only called by the security-definer functions above
-- and by pg_cron (as the database owner).
REVOKE ALL ON FUNCTION public.next_room_go_live_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_scheduled_room_relists() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_room_go_live_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_room_status(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.manager_update_room(UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_room_status(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manager_update_room(UUID, JSONB) TO anon, authenticated;

-- Enable pg_cron (if available) and run the promotion job every minute.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
      EXECUTE 'CREATE EXTENSION pg_cron';
    END IF;
  END IF;
END $$;

DO $$
DECLARE
  v_jobid BIGINT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO v_jobid
    FROM cron.job
    WHERE jobname = 'homerentin-publish-room-relists';

    IF v_jobid IS NOT NULL THEN
      PERFORM cron.unschedule(v_jobid);
    END IF;

    PERFORM cron.schedule(
      'homerentin-publish-room-relists',
      '* * * * *',
      'SELECT public.publish_scheduled_room_relists();'
    );
  END IF;
END $$;

-- Ask PostgREST to expose the new column and RPCs immediately.
NOTIFY pgrst, 'reload schema';

COMMIT;
