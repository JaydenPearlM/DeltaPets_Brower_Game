-- Approved economy: common 100, uncommon 250, rare 500, epic 1000 Dots.
-- Apply only with separate approval, after 20261206211642 and recovery-to-storage.
-- No player backfill. Existing zero-price listings require explicit review; do not reprice them silently.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.registry_sold_eggs DROP CONSTRAINT registry_sold_eggs_sale_dots_check;
ALTER TABLE public.registry_sold_eggs ALTER COLUMN sale_dots DROP DEFAULT;
ALTER TABLE public.registry_sold_eggs ADD CONSTRAINT registry_sold_eggs_sale_dots_check CHECK (sale_dots BETWEEN 100 AND 1000);
ALTER TABLE public.registry_adoptions DROP CONSTRAINT registry_adoptions_cost_dots_check;
ALTER TABLE public.registry_adoptions ALTER COLUMN cost_dots DROP DEFAULT;
ALTER TABLE public.registry_adoptions ADD CONSTRAINT registry_adoptions_cost_dots_check CHECK (cost_dots BETWEEN 100 AND 1000);

-- Snapshot of existing species rarity definitions, not client-supplied rarity.
CREATE FUNCTION public.registry_egg_sale_price(p_species text)
RETURNS integer LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT price FROM (VALUES
    ('kithna_clodian', 250),
    ('kithna_pebelin', 100),
    ('kithna_magmado', 500),
    ('kithna_shade', 100),
    ('kithna_glimmer', 1000)
  ) AS approved(species,price) WHERE species=p_species;
$$;
CREATE OR REPLACE FUNCTION public.registry_sell_egg(p_user_id uuid, p_egg_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_egg public.pets%ROWTYPE; v_related jsonb; v_price integer;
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
  v_price := public.registry_egg_sale_price(v_egg.species);
  IF v_price IS NULL OR lower(v_egg.name) LIKE '%prismatic%' OR lower(v_egg.name) LIKE '%mystery%' THEN
    RAISE EXCEPTION 'This egg has no approved Registry price.';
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
  INSERT INTO public.registry_sold_eggs(id,seller_id,egg,related,sale_dots) VALUES(p_egg_id,p_user_id,to_jsonb(v_egg),v_related,v_price);
  UPDATE public.wallets SET dots = dots + v_price, updated_at = clock_timestamp() WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Player wallet not found.'; END IF;
  DELETE FROM public.pets WHERE id = p_egg_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Egg is no longer available.'; END IF;
  RETURN jsonb_build_object('success',true,'egg_id',p_egg_id,'dots',v_price);
END;
$$;

CREATE OR REPLACE FUNCTION public.registry_publish_adoption(p_egg_id uuid, p_candidate jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_next timestamptz; v_slot integer; v_egg public.registry_sold_eggs%ROWTYPE; v_key text; v_total integer := 0; v_iv_total integer := 0;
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
    FOREACH v_key IN ARRAY ARRAY['hp','atk','def','spd','magi','mana'] LOOP
      IF coalesce(p_candidate->'raw_stats'->>v_key,'') !~ '^[0-9]{1,6}$'
        OR coalesce(p_candidate->'iv'->>v_key,'') !~ '^[0-7]$' THEN
        RAISE EXCEPTION 'Invalid adoption candidate.';
      END IF;
      v_total := v_total + (p_candidate->'raw_stats'->>v_key)::integer;
      v_iv_total := v_iv_total + (p_candidate->'iv'->>v_key)::integer;
    END LOOP;
    IF v_iv_total <> 7 OR (p_candidate->'raw_stats'->>'spd')::integer < 1
      OR public.registry_egg_sale_price(v_egg.egg->>'species') IS NULL THEN
      RAISE EXCEPTION 'Invalid adoption candidate.';
    END IF;
    INSERT INTO public.registry_adoptions(egg_id,slot,candidate,cost_dots)
      VALUES(p_egg_id,v_slot,p_candidate,greatest(100,least(1000,10*v_total)));
  END IF;
  UPDATE public.registry_sold_eggs SET processed_at=clock_timestamp(),
    outcome=CASE WHEN p_candidate IS NULL THEN 'corrupted' ELSE 'listed' END WHERE id=p_egg_id;
  UPDATE public.registry_adoption_schedule SET next_due_at=clock_timestamp()+interval '24 hours' WHERE singleton;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.registry_adopt_kith(p_user_id uuid,p_listing_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_listing public.registry_adoptions%ROWTYPE; v_source public.registry_sold_eggs%ROWTYPE;
  v_pet public.pets%ROWTYPE; v_base jsonb; v_iv jsonb; v_elements jsonb; v_calculated jsonb; v_now timestamptz:=clock_timestamp();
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
  DELETE FROM public.pet_mutations WHERE pet_id=v_pet.id;
  IF jsonb_array_length(v_source.related->'mutations') > 0 THEN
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
  v_calculated := public.calculate_pet_combat_stats(v_pet.id);
  UPDATE public.pets SET hp_max=(v_calculated->>'hp_max')::int, hp_cur=(v_calculated->>'hp_max')::int,
    atk=(v_calculated->>'atk')::int, def=(v_calculated->>'def')::int,
    spd=(v_calculated->>'spd')::int, magi=(v_calculated->>'magi')::int, mana=(v_calculated->>'mana')::int
    WHERE id=v_pet.id;
  UPDATE public.registry_adoptions SET adopted_at=v_now,adopted_by=p_user_id WHERE id=p_listing_id;
  RETURN jsonb_build_object('success',true,'pet_id',v_pet.id,'destination','storage','dots',v_listing.cost_dots);
END;
$$;

REVOKE ALL ON FUNCTION public.registry_egg_sale_price(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.registry_egg_sale_price(text) TO service_role;
COMMIT;
