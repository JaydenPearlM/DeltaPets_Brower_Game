-- Separate application approval required. No backfill or historic refunds.
-- Reuses the prepared Registry recovery transaction independently of exchange economy.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.registry_require_storage_space(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_total integer; v_pets integer;
BEGIN
  -- Callers hold the same profile lock as apply_pet_storage_action/hatch_pet.
  SELECT count(*), count(*) FILTER (WHERE p.stage::text IS DISTINCT FROM 'egg')
    INTO v_total, v_pets FROM public.pets p
    WHERE p.user_id = p_user_id AND p.runaway_at IS NULL AND NOT p.ran_away
      AND (p.location = 'storage' OR (p.location IN ('active','party') AND NOT EXISTS (
        SELECT 1 FROM public.party_slots s WHERE s.user_id = p_user_id AND s.pet_id = p.id)));
  IF v_total >= 50 OR v_pets >= 30 THEN
    RAISE EXCEPTION 'Kith storage is full. Make room before continuing.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.recover_runaway_pet_with_payment(
  p_user_id uuid, p_pet_id uuid, p_dots integer, p_crystals integer
) RETURNS TABLE(party_slot integer, destination text, message text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_pet public.pets%ROWTYPE; v_now timestamptz := clock_timestamp();
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to recover this Delta.';
  END IF;
  IF p_user_id IS NULL OR p_pet_id IS NULL OR p_dots IS NULL OR p_crystals IS NULL
    OR p_dots < 0 OR p_crystals < 0
    OR ((p_dots > 0)::integer + (p_crystals > 0)::integer) <> 1 THEN
    RAISE EXCEPTION 'Invalid recovery payment.';
  END IF;
  PERFORM 1 FROM public.profiles WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Player profile not found.'; END IF;
  -- Coordinate with both the legacy recovery function and storage transactions.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  SELECT * INTO v_pet FROM public.pets WHERE id = p_pet_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That Delta was not found.'; END IF;
  IF NOT v_pet.ran_away OR v_pet.runaway_at IS NULL THEN
    RAISE EXCEPTION 'That Delta has not run away.';
  END IF;
  IF v_now - v_pet.runaway_at >= interval '48 hours' THEN
    RAISE EXCEPTION 'The recovery window for that Delta has expired.';
  END IF;
  PERFORM public.registry_require_storage_space(p_user_id);
  -- Qualify the table directly: spend_wallet inherits an empty search_path and
  -- its unqualified wallets reference fails. Do not change that shared function.
  UPDATE public.wallets SET dots = dots - p_dots, crystals = crystals - p_crystals, updated_at = v_now
    WHERE user_id = p_user_id AND dots >= p_dots AND crystals >= p_crystals;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not enough recovery currency.'; END IF;
  DELETE FROM public.party_slots WHERE user_id = p_user_id AND pet_id = p_pet_id;
  UPDATE public.pets SET ran_away = false, runaway_at = NULL, is_active = false,
    location = 'storage', hunger = 50, clean = 50, happy = 50, comfort = 50, rest = 50,
    energy = 100, neglect_hours = 0, last_care_decay_at = v_now, last_cared_at = v_now,
    last_fed_at = v_now, last_hunger_decay_at = v_now, updated_at = v_now
    WHERE id = p_pet_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recovery could not be completed.'; END IF;
  RETURN QUERY SELECT NULL::integer, 'storage'::text, 'Your Kith has returned to storage.'::text;
END;
$$;

REVOKE ALL ON FUNCTION public.registry_require_storage_space(uuid), public.recover_runaway_pet_with_payment(uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.registry_require_storage_space(uuid), public.recover_runaway_pet_with_payment(uuid,uuid,integer,integer) TO service_role;
COMMIT;
