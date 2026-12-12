-- Approved calculated Speed floor only. No player rows, rolls or progression are rewritten.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.calculate_pet_combat_stats(p_pet_id uuid) RETURNS jsonb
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
    n := greatest(CASE WHEN k='spd' THEN 1 ELSE 0 END,(to_jsonb(b)->>('base_'||k))::integer+(a->>k)::integer+modifier
      +CASE WHEN standard OR k='mana' THEN coalesce((effects->>k)::integer,0) ELSE 0 END);
    result := result || jsonb_build_object(k,n);
  END LOOP;
  RETURN result || jsonb_build_object('hp_max',greatest(1,(result->>'hp')::integer*2),
    'mp_max',(result->>'mana')::integer*3);
END; $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
