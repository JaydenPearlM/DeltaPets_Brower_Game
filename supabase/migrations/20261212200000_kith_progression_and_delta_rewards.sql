-- Apply only after separate approval. No backfill, rerolls or historical rewards.
-- Existing pet_stats stores the current stage's base; level-one allocations remain IVs.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.calculate_pet_combat_stats(p_pet_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  p public.pets%ROWTYPE; b public.pet_stats%ROWTYPE;
  a jsonb; effects jsonb := '{}'::jsonb; result jsonb := '{}'::jsonb;
  k text; n integer; modifier integer; standard boolean;
  strong text[]; weak text;
BEGIN
  SELECT * INTO STRICT p FROM public.pets WHERE id=p_pet_id;
  SELECT * INTO STRICT b FROM public.pet_stats WHERE pet_id=p_pet_id;
  standard := p.stage::text <> 'egg' AND p.line::text NOT IN ('null_element','voidborne');
  strong := coalesce(p.growth_strong_stats, ARRAY[]::text[]);
  weak := nullif(p.growth_weak_stat,'');
  IF standard AND (cardinality(strong)>2
    OR (SELECT count(DISTINCT x) FROM unnest(strong) x)<>cardinality(strong)
    OR NOT strong <@ ARRAY['hp','atk','def','spd','magi','mana']::text[]
    OR weak IS NOT NULL AND (weak<>ALL(ARRAY['hp','atk','def','spd','magi','mana']) OR weak=ANY(strong)))
  THEN RAISE EXCEPTION 'Kith growth traits require review'; END IF;
  SELECT jsonb_build_object('hp',coalesce(sum(hp),0),'atk',coalesce(sum(atk),0),
    'def',coalesce(sum(def),0),'spd',coalesce(sum(spd),0),
    'magi',coalesce(sum(magi),0),'mana',coalesce(sum(mana),0)) INTO a
    FROM public.pet_stat_allocations WHERE pet_id=p_pet_id AND level>=1;
  SELECT t.effects INTO effects FROM public.passive_traits t
    WHERE t.is_active AND (p.passive_trait_id IS NOT NULL AND t.id=p.passive_trait_id
      OR p.passive_trait_id IS NULL AND t.key=p.passive_trait_key);
  effects := coalesce(effects,'{}'::jsonb);
  FOREACH k IN ARRAY ARRAY['hp','atk','def','spd','magi','mana'] LOOP
    modifier := CASE WHEN NOT standard THEN 0 WHEN k=ANY(strong) THEN 2 WHEN k=weak THEN -2 ELSE 0 END;
    n := greatest(0,(to_jsonb(b)->>('base_'||k))::integer+(a->>k)::integer+modifier
      +CASE WHEN standard OR k='mana' THEN coalesce((effects->>k)::integer,0) ELSE 0 END);
    result := result || jsonb_build_object(k,n);
  END LOOP;
  RETURN result || jsonb_build_object('hp_max',greatest(1,(result->>'hp')::integer*2),
    'mp_max',(result->>'mana')::integer*3);
END; $$;
REVOKE ALL ON FUNCTION public.calculate_pet_combat_stats(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_pet_combat_stats(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.allocate_level2_stats(p_user_id uuid,p_pet_id uuid,p_request_id uuid,p_allocation jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  p public.pets%ROWTYPE; old_request public.pet_stat_spend_receipts%ROWTYPE;
  k text; n integer; spent integer:=0; available_levels integer[]; idx integer:=1;
  receipt jsonb; calculated jsonb;
BEGIN
  IF p_request_id IS NULL OR jsonb_typeof(p_allocation) IS DISTINCT FROM 'object'
    OR (SELECT count(*) FROM jsonb_object_keys(p_allocation))<>6 THEN RAISE EXCEPTION 'L2_POINTS'; END IF;
  FOREACH k IN ARRAY ARRAY['hp','atk','magi','def','spd','mana'] LOOP
    IF NOT p_allocation ? k OR jsonb_typeof(p_allocation->k)<>'number'
      OR (p_allocation->>k)!~'^(0|[1-9][0-9]?)$' THEN RAISE EXCEPTION 'L2_POINTS'; END IF;
    n:=(p_allocation->>k)::integer;
    IF n>29 THEN RAISE EXCEPTION 'L2_POINTS'; END IF;
    spent:=spent+n;
  END LOOP;
  IF spent<1 OR spent>29 THEN RAISE EXCEPTION 'L2_POINTS'; END IF;
  SELECT * INTO p FROM public.pets WHERE id=p_pet_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'L2_NOT_FOUND'; END IF;
  IF p.species IS NULL OR p.species NOT IN ('water_starter','fire_starter','earth_starter','air_starter',
    'ice_starter','storm_starter','light_starter','shadow_night_bad','shadow_day_good',
    'kithna_clodian','kithna_pebelin','kithna_magmado','kithna_shade','kithna_glimmer','velune')
    OR p.line::text NOT IN ('water','fire','earth','air','ice','storm','light','shadow')
    OR p.stage::text='egg' OR p.ran_away THEN RAISE EXCEPTION 'L2_INELIGIBLE'; END IF;
  SELECT * INTO old_request FROM public.pet_stat_spend_receipts WHERE pet_id=p_pet_id AND request_id=p_request_id;
  IF FOUND THEN
    IF old_request.allocation<>p_allocation THEN RAISE EXCEPTION 'L2_CONFLICT'; END IF;
    RETURN old_request.result;
  END IF;
  IF p.level NOT BETWEEN 2 AND 30 OR spent>p.unspent_points THEN RAISE EXCEPTION 'L2_POINTS'; END IF;
  SELECT array_agg(l ORDER BY l) INTO available_levels FROM generate_series(2,p.level) l
    WHERE NOT EXISTS(SELECT 1 FROM public.pet_stat_allocations pa WHERE pa.pet_id=p_pet_id AND pa.level=l);
  IF p.unspent_points<>coalesce(cardinality(available_levels),0)
    OR EXISTS(SELECT 1 FROM public.pet_stat_allocations pa WHERE pa.pet_id=p_pet_id
      AND (pa.level>p.level OR pa.level>1 AND pa.hp+pa.atk+pa.magi+pa.def+pa.spd+pa.mana<>1))
    THEN RAISE EXCEPTION 'L2_RECONCILIATION_REQUIRED'; END IF;
  calculated:=public.calculate_pet_combat_stats(p_pet_id);
  -- Accept the pre-upgrade base+allocation cache OR the new component-derived cache.
  -- Never infer an IV reroll or overwrite unexplained stored stat differences.
  IF NOT (p.hp_max=(calculated->>'hp_max')::integer AND p.atk=(calculated->>'atk')::integer
    AND p.magi=(calculated->>'magi')::integer AND p.def=(calculated->>'def')::integer
    AND p.spd=(calculated->>'spd')::integer AND p.mana=(calculated->>'mana')::integer)
    AND NOT EXISTS(SELECT 1 FROM public.pet_stats b CROSS JOIN LATERAL(
      SELECT coalesce(sum(hp),0) hp,coalesce(sum(atk),0) atk,coalesce(sum(magi),0) magi,
        coalesce(sum(def),0) def,coalesce(sum(spd),0) spd,coalesce(sum(mana),0) mana
      FROM public.pet_stat_allocations WHERE pet_id=p_pet_id AND level>=1
    ) a WHERE b.pet_id=p_pet_id AND p.hp_max=greatest(1,2*(b.base_hp+a.hp))
      AND p.atk=b.base_atk+a.atk AND p.magi=b.base_magi+a.magi AND p.def=b.base_def+a.def
      AND p.spd=b.base_spd+a.spd AND p.mana=b.base_mana+a.mana)
  THEN RAISE EXCEPTION 'L2_RECONCILIATION_REQUIRED'; END IF;
  FOREACH k IN ARRAY ARRAY['hp','atk','magi','def','spd','mana'] LOOP
    FOR n IN 1..(p_allocation->>k)::integer LOOP
      INSERT INTO public.pet_stat_allocations(pet_id,level,hp,atk,magi,def,spd,mana)
        VALUES(p_pet_id,available_levels[idx],(k='hp')::integer,(k='atk')::integer,(k='magi')::integer,
          (k='def')::integer,(k='spd')::integer,(k='mana')::integer);
      idx:=idx+1;
    END LOOP;
  END LOOP;
  calculated:=public.calculate_pet_combat_stats(p_pet_id);
  UPDATE public.pets SET unspent_points=unspent_points-spent,
    hp_max=(calculated->>'hp_max')::integer,hp_cur=least(hp_cur,(calculated->>'hp_max')::integer),
    atk=(calculated->>'atk')::integer,magi=(calculated->>'magi')::integer,
    def=(calculated->>'def')::integer,spd=(calculated->>'spd')::integer,mana=(calculated->>'mana')::integer
    WHERE id=p_pet_id RETURNING * INTO p;
  receipt:=jsonb_build_object('request_id',p_request_id,'pet_id',p_pet_id,'spent',spent,
    'unspent_points',p.unspent_points,'hp_max',p.hp_max,'hp_cur',p.hp_cur,
    'atk',p.atk,'magi',p.magi,'def',p.def,'spd',p.spd,'mana',p.mana);
  INSERT INTO public.pet_stat_spend_receipts(pet_id,request_id,allocation,result)
    VALUES(p_pet_id,p_request_id,p_allocation,receipt);
  RETURN receipt;
END; $$;

CREATE FUNCTION public.commit_solen_lowform(p_user_id uuid,p_pet_id uuid,p_species text,p_next_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  p public.pets%ROWTYPE; b public.pet_stats%ROWTYPE; delta_id uuid;
  previous_hp integer; previous_max integer; calculated jsonb;
BEGIN
  PERFORM 1 FROM public.profiles WHERE user_id=p_user_id FOR UPDATE;
  SELECT * INTO p FROM public.pets WHERE id=p_pet_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Kith not found.'); END IF;
  -- Only the explicitly approved Solen line is enabled. Voidborne is excluded.
  IF p.species IS DISTINCT FROM 'light_starter' OR p_species IS DISTINCT FROM p.species
    OR p.line::text<>'light' OR p_next_name IS DISTINCT FROM 'Solite'
    OR p.stage::text<>'hatchling' OR p.ran_away OR p.level<15 OR p.hp_cur<=0
  THEN RETURN jsonb_build_object('success',false,'error','This Kith is not eligible for Solite evolution.'); END IF;
  -- Do not evolve a Kith whose pre-evolution battle snapshot is still active.
  IF EXISTS(SELECT 1 FROM public.wildwood_rooms r JOIN public.wildwood_expeditions e ON e.id=r.expedition_id
    WHERE e.user_id=p_user_id AND r.event_payload#>>'{battle,status}'='active'
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(r.event_payload#>'{battle,participants}','[]'::jsonb)
        ||coalesce(r.event_payload#>'{battle,reserves}','[]'::jsonb)) participant
        WHERE coalesce(participant->>'sourcePetId',participant->>'id')=p_pet_id::text))
  THEN RETURN jsonb_build_object('success',false,'error','Finish the active Wildwood battle before evolving.'); END IF;
  SELECT * INTO STRICT b FROM public.pet_stats WHERE pet_id=p_pet_id FOR UPDATE;
  SELECT id INTO delta_id FROM public.item_defs WHERE slug='light-delta';
  IF NOT FOUND THEN RAISE EXCEPTION 'Light Delta definition unavailable'; END IF;
  UPDATE public.inventory SET qty=qty-10 WHERE user_id=p_user_id AND item_id=delta_id AND qty>=10;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Evolution requires ten Light Deltas.'); END IF;
  previous_hp:=p.hp_cur; previous_max:=p.hp_max;
  UPDATE public.pet_stats SET base_hp=ceil(b.base_hp*1.5),base_atk=ceil(b.base_atk*1.5),
    base_def=ceil(b.base_def*1.5),base_spd=ceil(b.base_spd*1.5),base_magi=ceil(b.base_magi*1.5),
    base_mana=ceil(b.base_mana*1.5),base_total=ceil(b.base_hp*1.5)+ceil(b.base_atk*1.5)
      +ceil(b.base_def*1.5)+ceil(b.base_spd*1.5)+ceil(b.base_magi*1.5)+ceil(b.base_mana*1.5)
    WHERE pet_id=p_pet_id;
  calculated:=public.calculate_pet_combat_stats(p_pet_id);
  UPDATE public.pets SET stage='lowform',name='Solite',hp_max=(calculated->>'hp_max')::integer,
    hp_cur=(calculated->>'hp_max')::integer,atk=(calculated->>'atk')::integer,
    def=(calculated->>'def')::integer,spd=(calculated->>'spd')::integer,
    magi=(calculated->>'magi')::integer,mana=(calculated->>'mana')::integer
    WHERE id=p_pet_id RETURNING * INTO p;
  -- MP is battle-local; new battle snapshots start at the new maximum, no persisted MP pool exists.
  RETURN jsonb_build_object('success',true,'pet',jsonb_build_object('id',p.id,'name',p.name,'species',p.species,
    'line',p.line,'stage',p.stage,'hp_cur',p.hp_cur,'hp_max',p.hp_max,'xp',p.xp,
    'mp_cur',calculated->'mp_max','mp_max',calculated->'mp_max'),
    'previous_hp',previous_hp,'previous_hp_max',previous_max,'consumed_deltas',10,'delta_slug','light-delta');
END; $$;

REVOKE ALL ON FUNCTION public.commit_solen_lowform(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_solen_lowform(uuid,uuid,text,text) TO service_role;

CREATE FUNCTION public.settle_wildwood_victory_rewards(p_user_id uuid,p_room_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.wildwood_rooms%ROWTYPE; xp jsonb; enemy jsonb; rewards jsonb:='[]'::jsonb;
  delta_id uuid; element text;
BEGIN
  -- Existing XP routine retains its full ownership, result and participant checks.
  PERFORM 1 FROM public.profiles WHERE user_id=p_user_id FOR UPDATE;
  xp:=public.settle_wildwood_victory_xp(p_user_id,p_room_id);
  SELECT * INTO STRICT r FROM public.wildwood_rooms WHERE id=p_room_id FOR UPDATE;
  IF r.event_payload ? 'deltaRewards' THEN
    RETURN jsonb_build_object('xp',xp,'deltas',r.event_payload->'deltaRewards');
  END IF;
  IF r.event_payload->>'deltaRewardVersion'='1' THEN
    FOR enemy IN SELECT value FROM jsonb_array_elements(r.event_payload#>'{battle,participants}')
      WHERE value->>'side'='enemy' LOOP
      IF enemy->>'defeated' IS DISTINCT FROM 'true' OR (enemy->>'hpCur')::integer IS DISTINCT FROM 0
        THEN RAISE EXCEPTION 'Enemy is not defeated'; END IF;
      element:=enemy->>'element';
      -- Flat 70% temporarily approved. Never reroll a persisted miss; no Voidborne rewards invented.
      IF element IN ('water','fire','earth','air','ice','storm','light','shadow') AND random()<0.7 THEN
        SELECT id INTO delta_id FROM public.item_defs WHERE slug=element||'-delta';
        IF NOT FOUND THEN RAISE EXCEPTION 'Elemental Delta definition unavailable'; END IF;
        INSERT INTO public.inventory AS owned(user_id,item_id,qty) VALUES(p_user_id,delta_id,1)
          ON CONFLICT(user_id,item_id) DO UPDATE SET qty=owned.qty+1;
        rewards:=rewards||jsonb_build_array(jsonb_build_object('enemyId',enemy->>'id',
          'element',element,'slug',element||'-delta','amount',1));
      END IF;
    END LOOP;
    UPDATE public.wildwood_rooms SET event_payload=jsonb_set(event_payload,'{deltaRewards}',rewards) WHERE id=p_room_id;
  END IF;
  RETURN jsonb_build_object('xp',xp,'deltas',rewards);
END; $$;
REVOKE ALL ON FUNCTION public.settle_wildwood_victory_rewards(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_wildwood_victory_rewards(uuid,uuid) TO service_role;

-- Preserve the existing naming view's columns, ownership and options.
DO $$ DECLARE definition text; BEGIN
  IF to_regclass('public.admin_user_starters') IS NOT NULL THEN
    definition:=pg_get_viewdef('public.admin_user_starters'::regclass,true);
    EXECUTE 'CREATE OR REPLACE VIEW public.admin_user_starters AS '||replace(definition,'''Solkit''::text','''Solite''::text');
  END IF;
END $$;
CREATE FUNCTION public.kith_progression_readiness() RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT 2; $$;
REVOKE ALL ON FUNCTION public.kith_progression_readiness() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kith_progression_readiness() TO service_role;
COMMIT;
