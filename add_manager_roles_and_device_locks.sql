-- HomeRentin: locked account niches (sourcer / property manager) and
-- one-identity-per-device fingerprint locks.
--
-- Run this once in the Supabase SQL editor (or with a valid Management API
-- personal access token). It is safe to run more than once.

BEGIN;

-- 1. Niche lock on users -----------------------------------------------------
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS manager_role TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_manager_role_check'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_manager_role_check
      CHECK (manager_role IS NULL OR manager_role IN ('sourcer', 'owner'));
  END IF;
END $$;

-- Backfill existing accounts before enabling the lock:
-- accounts that already own/manage properties are property managers.
UPDATE public.users u
SET manager_role = 'owner'
WHERE u.manager_role IS NULL
  AND length(regexp_replace(COALESCE(u.phone_number, ''), '[^0-9]', '', 'g')) >= 9
  AND EXISTS (
    SELECT 1
    FROM public.properties p
    WHERE right(regexp_replace(COALESCE(p.user_phone, ''), '[^0-9]', '', 'g'), 9)
        = right(regexp_replace(u.phone_number, '[^0-9]', '', 'g'), 9)
      AND length(regexp_replace(COALESCE(p.user_phone, ''), '[^0-9]', '', 'g')) >= 9
  );

-- Existing users who only have sourced (hustler) rooms are sourcers.
UPDATE public.users u
SET manager_role = 'sourcer'
WHERE u.manager_role IS NULL
  AND length(regexp_replace(COALESCE(u.phone_number, ''), '[^0-9]', '', 'g')) >= 9
  AND EXISTS (
    SELECT 1
    FROM public.rooms r
    WHERE r.listing_source = 'hustler'
      AND right(regexp_replace(COALESCE(r.user_phone, ''), '[^0-9]', '', 'g'), 9)
        = right(regexp_replace(u.phone_number, '[^0-9]', '', 'g'), 9)
      AND length(regexp_replace(COALESCE(r.user_phone, ''), '[^0-9]', '', 'g')) >= 9
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.properties p
    WHERE right(regexp_replace(COALESCE(p.user_phone, ''), '[^0-9]', '', 'g'), 9)
        = right(regexp_replace(u.phone_number, '[^0-9]', '', 'g'), 9)
      AND length(regexp_replace(COALESCE(p.user_phone, ''), '[^0-9]', '', 'g')) >= 9
  );

-- Once a role is set it can never change, even through direct REST updates.
CREATE OR REPLACE FUNCTION public.lock_manager_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.manager_role IS NOT NULL
     AND NEW.manager_role IS DISTINCT FROM OLD.manager_role THEN
    RAISE EXCEPTION 'Your HomeRentin account niche is locked and cannot be changed.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_lock_manager_role ON public.users;
CREATE TRIGGER users_lock_manager_role
  BEFORE UPDATE OF manager_role ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.lock_manager_role();

-- Sets the role once. Calling it again with a different role is rejected.
CREATE OR REPLACE FUNCTION public.set_manager_role(
  p_user_id UUID,
  p_role TEXT
)
RETURNS TABLE(success BOOLEAN, message TEXT, manager_role TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := lower(btrim(COALESCE(p_role, '')));
  v_current TEXT;
BEGIN
  IF v_role NOT IN ('sourcer', 'owner') THEN
    RETURN QUERY SELECT FALSE, 'Choose either sourcer or property manager.'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF p_user_id IS NULL THEN
    RETURN QUERY SELECT FALSE, 'Account not found.'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  SELECT u.manager_role
  INTO v_current
  FROM public.users u
  WHERE u.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'Account not found.'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_current IS NOT NULL THEN
    IF v_current = v_role THEN
      RETURN QUERY SELECT TRUE, 'Your account niche is already set.'::TEXT, v_current;
    ELSE
      RETURN QUERY SELECT FALSE,
        CASE v_current
          WHEN 'sourcer' THEN 'This account is registered as a sourcer and cannot switch to property manager.'
          ELSE 'This account is registered as a property manager and cannot switch to sourcer.'
        END::TEXT,
        v_current;
    END IF;
    RETURN;
  END IF;

  UPDATE public.users
  SET manager_role = v_role
  WHERE id = p_user_id;

  RETURN QUERY SELECT TRUE, 'Account niche locked in.'::TEXT, v_role;
END;
$$;

-- 2. Device fingerprint locks ------------------------------------------------
-- One HomeRentin identity per browser/device fingerprint. The browser hashes
-- local signals and only the hash is sent here.
CREATE TABLE IF NOT EXISTS public.device_locks (
  fingerprint_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_device_locks_user_id
  ON public.device_locks(user_id);

-- Only the security-definer RPCs below should touch device locks.
ALTER TABLE public.device_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.device_locks FROM anon, authenticated;

-- Links an existing account to this device, or rejects it when another
-- HomeRentin account already owns this device fingerprint.
CREATE OR REPLACE FUNCTION public.claim_device(
  p_user_id UUID,
  p_device_hash TEXT
)
RETURNS TABLE(success BOOLEAN, message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash TEXT := lower(btrim(COALESCE(p_device_hash, '')));
  v_locked_user UUID;
BEGIN
  IF p_user_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN
    RETURN QUERY SELECT FALSE, 'Account not found.'::TEXT;
    RETURN;
  END IF;

  -- Fingerprints are optional when the browser blocks canvas/WebGL signals.
  IF v_hash = '' THEN
    RETURN QUERY SELECT TRUE, 'Device check skipped.'::TEXT;
    RETURN;
  END IF;

  IF v_hash !~ '^[a-f0-9]{16,128}$' THEN
    RETURN QUERY SELECT FALSE, 'Device check failed. Refresh the page and try again.'::TEXT;
    RETURN;
  END IF;

  INSERT INTO public.device_locks(fingerprint_hash, user_id)
  VALUES (v_hash, p_user_id)
  ON CONFLICT (fingerprint_hash) DO NOTHING;

  IF FOUND THEN
    RETURN QUERY SELECT TRUE, 'Device linked to this account.'::TEXT;
    RETURN;
  END IF;

  SELECT dl.user_id
  INTO v_locked_user
  FROM public.device_locks dl
  WHERE dl.fingerprint_hash = v_hash;

  IF v_locked_user = p_user_id THEN
    RETURN QUERY SELECT TRUE, 'Device already linked to this account.'::TEXT;
  ELSE
    RETURN QUERY SELECT FALSE,
      'This device is already linked to another HomeRentin account. Sign in to that account instead.'::TEXT;
  END IF;
END;
$$;

-- 3. Account creation with device gate --------------------------------------
-- Drop the previous 4-argument overload so every caller goes through the gate.
DROP FUNCTION IF EXISTS public.create_user(VARCHAR, VARCHAR, VARCHAR, VARCHAR);

CREATE OR REPLACE FUNCTION public.create_user(
  p_username VARCHAR,
  p_phone_number VARCHAR,
  p_password VARCHAR,
  p_email VARCHAR DEFAULT NULL,
  p_device_hash TEXT DEFAULT NULL
)
RETURNS TABLE(success BOOLEAN, message TEXT, user_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  new_user_id UUID;
  hashed_pwd VARCHAR(255);
  v_hash TEXT := lower(btrim(COALESCE(p_device_hash, '')));
  v_locked_user UUID;
  v_constraint TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.users u WHERE u.username = p_username) THEN
    RETURN QUERY SELECT FALSE, 'Username already exists'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE u.phone_number = p_phone_number) THEN
    RETURN QUERY SELECT FALSE, 'Phone number already exists'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  IF v_hash <> '' THEN
    IF v_hash !~ '^[a-f0-9]{16,128}$' THEN
      RETURN QUERY SELECT FALSE, 'Device check failed. Refresh the page and try again.'::TEXT, NULL::UUID;
      RETURN;
    END IF;

    SELECT dl.user_id
    INTO v_locked_user
    FROM public.device_locks dl
    WHERE dl.fingerprint_hash = v_hash;

    IF v_locked_user IS NOT NULL THEN
      RETURN QUERY SELECT FALSE,
        'This device is already linked to a HomeRentin account. Sign in to that account, or use a different device.'::TEXT,
        NULL::UUID;
      RETURN;
    END IF;
  END IF;

  hashed_pwd := crypt(p_password, gen_salt('bf'));

  INSERT INTO public.users (username, phone_number, hashed_password, email)
  VALUES (p_username, p_phone_number, hashed_pwd, p_email)
  RETURNING id INTO new_user_id;

  IF v_hash <> '' THEN
    INSERT INTO public.device_locks (fingerprint_hash, user_id)
    VALUES (v_hash, new_user_id);
  END IF;

  RETURN QUERY SELECT TRUE, 'User created successfully'::TEXT, new_user_id;

EXCEPTION
  WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    -- The failed block (including the new user row) has been rolled back.
    IF v_constraint = 'device_locks_pkey'
       OR (v_hash <> '' AND EXISTS (
         SELECT 1 FROM public.device_locks dl WHERE dl.fingerprint_hash = v_hash
       )) THEN
      RETURN QUERY SELECT FALSE,
        'This device is already linked to a HomeRentin account. Sign in to that account, or use a different device.'::TEXT,
        NULL::UUID;
    ELSIF EXISTS (SELECT 1 FROM public.users u WHERE u.username = p_username) THEN
      RETURN QUERY SELECT FALSE, 'Username already exists'::TEXT, NULL::UUID;
    ELSIF EXISTS (SELECT 1 FROM public.users u WHERE u.phone_number = p_phone_number) THEN
      RETURN QUERY SELECT FALSE, 'Phone number already exists'::TEXT, NULL::UUID;
    ELSE
      RETURN QUERY SELECT FALSE, 'Could not create the account. Please try again.'::TEXT, NULL::UUID;
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_manager_role(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_device(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_user(VARCHAR, VARCHAR, VARCHAR, VARCHAR, TEXT) TO anon, authenticated;

-- Ask PostgREST to pick up the new column, table and function overloads.
NOTIFY pgrst, 'reload schema';

COMMIT;
