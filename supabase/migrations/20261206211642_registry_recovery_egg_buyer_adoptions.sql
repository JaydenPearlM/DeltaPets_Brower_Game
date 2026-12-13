-- Approved for isolated LOCAL testing only. No backfill or historic refunds.
-- Zero sale/adoption prices are intentional pending later economy approval.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.registry_require_storage_space(p_user_id uuid)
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

CREATE TABLE public.registry_sold_eggs (
  id uuid PRIMARY KEY,
  seller_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  egg jsonb NOT NULL CHECK (jsonb_typeof(egg) = 'object'),
  related jsonb NOT NULL CHECK (jsonb_typeof(related) = 'object'),
  sale_dots integer NOT NULL DEFAULT 0 CHECK (sale_dots = 0),
  sold_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  outcome text CHECK (outcome IN ('listed','corrupted'))
);
CREATE INDEX registry_sold_eggs_pending ON public.registry_sold_eggs(sold_at,id) WHERE processed_at IS NULL;
CREATE TABLE public.registry_adoptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  egg_id uuid NOT NULL UNIQUE REFERENCES public.registry_sold_eggs(id),
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 5),
  candidate jsonb NOT NULL CHECK (jsonb_typeof(candidate) = 'object'),
  cost_dots integer NOT NULL DEFAULT 0 CHECK (cost_dots = 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  adopted_at timestamptz,
  adopted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX registry_adoptions_available_slot ON public.registry_adoptions(slot) WHERE adopted_at IS NULL;
CREATE TABLE public.registry_adoption_schedule (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  next_due_at timestamptz NOT NULL
);
INSERT INTO public.registry_adoption_schedule VALUES (true, now() + interval '24 hours');
ALTER TABLE public.registry_sold_eggs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registry_adoptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registry_adoption_schedule ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registry_sold_eggs, public.registry_adoptions, public.registry_adoption_schedule FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.registry_sold_eggs, public.registry_adoptions, public.registry_adoption_schedule TO service_role;

CREATE FUNCTION public.registry_sell_egg(p_user_id uuid, p_egg_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_egg public.pets%ROWTYPE; v_related jsonb;
BEGIN
  PERFORM 1 FROM public.profiles WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Player profile not found.'; END IF;
  SELECT * INTO v_egg FROM public.pets WHERE id = p_egg_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Egg is no longer available.'; END IF;
  IF v_egg.stage::text <> 'egg' OR v_egg.location <> 'storage' OR v_egg.is_favorite
    OR v_egg.ran_away OR v_egg.runaway_at IS NOT NULL
    OR EXISTS (SELECT 1 FROM public.hatchery_slots WHERE pet_id = p_egg_id)
    OR EXISTS (SELECT 1 FROM public.party_slots WHERE pet_id = p_egg_id)
    OR EXISTS (SELECT 1 FROM public.legendary_kith_event_state WHERE egg_pet_id = p_egg_id) THEN
    RAISE EXCEPTION 'This egg cannot be sold. Only unprotected eggs in storage are eligible.';
  END IF;
  -- Keep the original egg and its generated attributes before cascading removal.
  SELECT jsonb_build_object(
    'mutations', coalesce((SELECT jsonb_agg(to_jsonb(m)) FROM public.pet_mutations m WHERE pet_id=p_egg_id),'[]'::jsonb),
    'elements', coalesce((SELECT to_jsonb(e) FROM public.pet_elements e WHERE pet_id=p_egg_id),'{}'::jsonb),
    'affinities', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM public.pet_element_affinities a WHERE pet_id=p_egg_id),'[]'::jsonb),
    'deltas', coalesce((SELECT to_jsonb(d) FROM public.pet_element_deltas d WHERE pet_id=p_egg_id),'{}'::jsonb),
    'stats', (SELECT to_jsonb(s) FROM public.pet_stats s WHERE pet_id=p_egg_id),
    'allocations', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM public.pet_stat_allocations a WHERE pet_id=p_egg_id),'[]'::jsonb)
  ) INTO v_related;
  INSERT INTO public.registry_sold_eggs(id,seller_id,egg,related) VALUES(p_egg_id,p_user_id,to_jsonb(v_egg),v_related);
  UPDATE public.wallets SET dots = dots + 0 WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Player wallet not found.'; END IF;
  DELETE FROM public.pets WHERE id = p_egg_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Egg is no longer available.'; END IF;
  RETURN jsonb_build_object('success',true,'egg_id',p_egg_id,'dots',0);
END;
$$;

-- Only the background worker calls these; listing GETs never generate stock.
CREATE FUNCTION public.registry_next_adoption_egg()
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object('id',e.id,'egg',e.egg)
    FROM public.registry_sold_eggs e
    WHERE e.processed_at IS NULL
      AND EXISTS (SELECT 1 FROM public.registry_adoption_schedule WHERE next_due_at <= clock_timestamp())
      AND (SELECT count(*) FROM public.registry_adoptions WHERE adopted_at IS NULL) < 5
    ORDER BY e.sold_at,e.id LIMIT 1;
$$;

CREATE FUNCTION public.registry_publish_adoption(p_egg_id uuid, p_candidate jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_next timestamptz; v_slot integer; v_egg public.registry_sold_eggs%ROWTYPE;
BEGIN
  SELECT next_due_at INTO v_next FROM public.registry_adoption_schedule WHERE singleton FOR UPDATE;
  IF NOT FOUND OR v_next > clock_timestamp() THEN RETURN false; END IF;
  SELECT available.slot INTO v_slot FROM generate_series(1,5) available(slot)
    WHERE NOT EXISTS (SELECT 1 FROM public.registry_adoptions a WHERE a.slot=available.slot AND a.adopted_at IS NULL)
    ORDER BY available.slot LIMIT 1;
  IF v_slot IS NULL THEN RETURN false; END IF;
  SELECT * INTO v_egg FROM public.registry_sold_eggs WHERE id=p_egg_id AND processed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_egg_id IS DISTINCT FROM (SELECT id FROM public.registry_sold_eggs WHERE processed_at IS NULL ORDER BY sold_at,id LIMIT 1) THEN RETURN false; END IF;
  IF p_candidate IS NOT NULL THEN
    IF jsonb_typeof(p_candidate->'pet') IS DISTINCT FROM 'object'
      OR p_candidate->'pet'->>'stage' IS DISTINCT FROM 'hatchling'
      OR (v_egg.egg->>'species' IS NOT NULL AND p_candidate->'pet'->>'species' IS DISTINCT FROM v_egg.egg->>'species')
      OR p_candidate->'pet'->>'line' IS DISTINCT FROM v_egg.egg->>'line' THEN
      RAISE EXCEPTION 'Invalid adoption candidate.';
    END IF;
    INSERT INTO public.registry_adoptions(egg_id,slot,candidate) VALUES(p_egg_id,v_slot,p_candidate);
  END IF;
  UPDATE public.registry_sold_eggs SET processed_at=clock_timestamp(),
    outcome=CASE WHEN p_candidate IS NULL THEN 'corrupted' ELSE 'listed' END WHERE id=p_egg_id;
  UPDATE public.registry_adoption_schedule SET next_due_at=clock_timestamp()+interval '24 hours' WHERE singleton;
  RETURN true;
END;
$$;

CREATE FUNCTION public.registry_adopt_kith(p_user_id uuid,p_listing_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_listing public.registry_adoptions%ROWTYPE; v_source public.registry_sold_eggs%ROWTYPE;
  v_pet public.pets%ROWTYPE; v_base jsonb; v_iv jsonb; v_elements jsonb; v_now timestamptz:=clock_timestamp();
BEGIN
  PERFORM 1 FROM public.profiles WHERE user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Player profile not found.'; END IF;
  SELECT * INTO v_listing FROM public.registry_adoptions WHERE id=p_listing_id AND adopted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This Kith has already been adopted.'; END IF;
  PERFORM public.registry_require_storage_space(p_user_id);
  SELECT * INTO STRICT v_source FROM public.registry_sold_eggs WHERE id=v_listing.egg_id;
  UPDATE public.wallets SET dots=dots-v_listing.cost_dots,updated_at=v_now
    WHERE user_id=p_user_id AND dots>=v_listing.cost_dots;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not enough Dots or wallet unavailable.'; END IF;
  SELECT * INTO v_pet FROM jsonb_populate_record(NULL::public.pets,
    v_source.egg || (v_listing.candidate->'pet') || jsonb_build_object(
      'id',v_source.id,'user_id',p_user_id,'location','storage','is_active',false,
      'is_favorite',false,'ran_away',false,'runaway_at',NULL,'hatchery_slot_index',NULL,
      'hatch_ends_at',NULL,'pending_hatch_minutes',NULL,'last_care_decay_at',v_now,
      'last_cared_at',v_now,'last_fed_at',v_now,'last_hunger_decay_at',v_now,'updated_at',v_now));
  INSERT INTO public.pets SELECT v_pet.*;
  -- The normal insert trigger may roll a mutation. Restore the egg's original
  -- assignments rather than rerolling its traits when ownership changes.
  IF jsonb_array_length(v_source.related->'mutations') > 0 THEN
    DELETE FROM public.pet_mutations WHERE pet_id=v_pet.id;
    INSERT INTO public.pet_mutations SELECT * FROM jsonb_populate_recordset(NULL::public.pet_mutations,v_source.related->'mutations');
  END IF;
  v_base:=v_listing.candidate->'base'; v_iv:=v_listing.candidate->'iv';
  INSERT INTO public.pet_stats(pet_id,base_hp,base_atk,base_def,base_spd,base_magi,base_mana,base_total)
    VALUES(v_pet.id,(v_base->>'hp')::int,(v_base->>'atk')::int,(v_base->>'def')::int,
      (v_base->>'spd')::int,(v_base->>'magi')::int,(v_base->>'mana')::int,(v_base->>'base_total')::int);
  INSERT INTO public.pet_stat_allocations(pet_id,level,hp,atk,def,spd,magi,mana)
    VALUES(v_pet.id,1,(v_iv->>'hp')::int,(v_iv->>'atk')::int,(v_iv->>'def')::int,
      (v_iv->>'spd')::int,(v_iv->>'magi')::int,(v_iv->>'mana')::int);
  v_elements:=jsonb_build_object('pet_id',v_pet.id,'null_element',0,'water',0,'fire',0,'earth',0,'air',0,'ice',0,'storm',0,'light',0,'shadow',0)
    || (v_source.related->'elements');
  IF v_pet.line::text IN ('water','fire','earth','air','ice','storm','light','shadow') THEN
    v_elements:=v_elements || jsonb_build_object(v_pet.line::text,greatest(1,coalesce((v_elements->>v_pet.line::text)::int,0)));
  END IF;
  INSERT INTO public.pet_elements SELECT * FROM jsonb_populate_record(NULL::public.pet_elements,v_elements);
  INSERT INTO public.pet_element_affinities SELECT * FROM jsonb_populate_recordset(NULL::public.pet_element_affinities,v_source.related->'affinities');
  IF v_source.related->'deltas' <> '{}'::jsonb THEN
    INSERT INTO public.pet_element_deltas SELECT * FROM jsonb_populate_record(NULL::public.pet_element_deltas,v_source.related->'deltas');
  END IF;
  UPDATE public.registry_adoptions SET adopted_at=v_now,adopted_by=p_user_id WHERE id=p_listing_id;
  RETURN jsonb_build_object('success',true,'pet_id',v_pet.id,'destination','storage','dots',v_listing.cost_dots);
END;
$$;

REVOKE ALL ON FUNCTION public.registry_require_storage_space(uuid),
  public.registry_sell_egg(uuid,uuid),public.registry_next_adoption_egg(),
  public.registry_publish_adoption(uuid,jsonb),public.registry_adopt_kith(uuid,uuid),
  public.recover_runaway_pet_with_payment(uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.registry_require_storage_space(uuid),
  public.registry_sell_egg(uuid,uuid),public.registry_next_adoption_egg(),
  public.registry_publish_adoption(uuid,jsonb),public.registry_adopt_kith(uuid,uuid),
  public.recover_runaway_pet_with_payment(uuid,uuid,integer,integer) TO service_role;
COMMIT;
