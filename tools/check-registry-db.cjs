// Real PostgreSQL tests. Refuses every database except an explicit isolated QA DB.
// pnpm exec node tools/check-registry-db.cjs registry_qa_<timestamp>
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const db = process.argv[2];
assert(/^registry_qa_\d+$/.test(db ?? ''), 'Pass an isolated registry_qa_<timestamp> database');
const args = ['exec','-i','supabase_db_deltapets','psql','-X','-U','postgres','-d',db,'-Atq','-v','ON_ERROR_STOP=1'];
function sql(text) {
  const r = spawnSync('docker',args,{input:text,encoding:'utf8',maxBuffer:4e6});
  if(r.status) throw Error(r.stderr || r.stdout);
  return r.stdout.trim();
}
function concurrent(text) {
  return new Promise(resolve=>{
    const p=spawn('docker',args,{windowsHide:true});let out='',err='';
    p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
    p.on('close',code=>resolve({code,out,err}));p.stdin.end(text);
  });
}
const fixture = `
 INSERT INTO auth.users(id) VALUES(u),(other);
 INSERT INTO public.profiles(user_id) VALUES(u),(other) ON CONFLICT DO NOTHING;
 INSERT INTO public.wallets(user_id,dots,crystals) VALUES(u,10000,10),(other,10000,10)
   ON CONFLICT(user_id) DO UPDATE SET dots=10000,crystals=10;
`;
const candidate = `jsonb_build_object('pet',jsonb_build_object('species','kithna_magmado','line','fire','stage','hatchling','name','Adoption fixture','level',1,'xp',0,'hp_max',12,'hp_cur',12,'atk',7,'def',6,'spd',6,'magi',6,'mana',6),
 'raw_stats','{"hp":6,"atk":7,"def":6,"spd":6,"magi":6,"mana":6}'::jsonb,
 'base','{"hp":5,"atk":5,"def":5,"spd":5,"magi":5,"mana":5,"base_total":30}'::jsonb,
 'iv','{"hp":1,"atk":2,"def":1,"spd":1,"magi":1,"mana":1}'::jsonb)`;
sql(`BEGIN; SET LOCAL request.jwt.claim.role='service_role';
CREATE FUNCTION public.registry_qa_fail_restore() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.name='Adoption failure fixture' THEN RAISE EXCEPTION 'QA forced adoption failure'; END IF;
 IF TG_OP='UPDATE' AND NEW.name='Registry failure fixture' AND OLD.ran_away AND NOT NEW.ran_away THEN RAISE EXCEPTION 'QA forced restoration failure'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER registry_qa_fail_restore BEFORE INSERT OR UPDATE ON public.pets FOR EACH ROW EXECUTE FUNCTION public.registry_qa_fail_restore();
DO $$
#variable_conflict use_variable
DECLARE u uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
 egg uuid; listing uuid; before_pet jsonb; after_pet jsonb; r record; balance int; i int; failed boolean;
BEGIN
 ${fixture}
 INSERT INTO public.pets(user_id,line,species,stage,location,is_active)
 VALUES(u,'fire','kithna_magmado','hatchling','active',true) RETURNING id INTO egg;
 INSERT INTO public.party_slots(user_id,pet_id,slot_index) VALUES(u,egg,1);
 INSERT INTO public.pets(id,user_id,line,species,stage,location,ran_away,runaway_at,level,xp,bond)
 VALUES(p,u,'fire','kithna_magmado','hatchling','storage',true,now()-interval '1 hour',5,123,17);
 SELECT to_jsonb(t) INTO before_pet FROM public.pets t WHERE id=p;
 -- Wrong owner and insufficient funds cannot charge or restore anything.
 BEGIN PERFORM public.recover_runaway_pet_with_payment(other,p,241,0); RAISE EXCEPTION 'Expected ownership rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'That Delta was not found.' THEN RAISE; END IF; END;
 BEGIN PERFORM public.recover_runaway_pet_with_payment(u,p,10001,0); RAISE EXCEPTION 'Expected funds rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Not enough recovery currency.' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=10000 FROM public.wallets WHERE user_id=u);
 ASSERT (SELECT ran_away FROM public.pets WHERE id=p);
 SELECT * INTO r FROM public.recover_runaway_pet_with_payment(u,p,241,0);
 ASSERT r.destination='storage' AND r.party_slot IS NULL;
 ASSERT (SELECT dots=9759 FROM public.wallets WHERE user_id=u);
 ASSERT (SELECT count(*)=1 FROM public.party_slots WHERE user_id=u AND pet_id=egg);
 ASSERT (SELECT is_active FROM public.pets WHERE id=egg), 'Existing main team changed';
 ASSERT (SELECT NOT ran_away AND runaway_at IS NULL AND location='storage' AND NOT is_active FROM public.pets WHERE id=p);
 SELECT to_jsonb(t) INTO after_pet FROM public.pets t WHERE id=p;
 ASSERT (before_pet - ARRAY['ran_away','runaway_at','is_active','location','hunger','clean','happy','comfort','rest','energy','neglect_hours','last_care_decay_at','last_cared_at','last_fed_at','last_hunger_decay_at','updated_at'])
   = (after_pet - ARRAY['ran_away','runaway_at','is_active','location','hunger','clean','happy','comfort','rest','energy','neglect_hours','last_care_decay_at','last_cared_at','last_fed_at','last_hunger_decay_at','updated_at']), 'Original Kith data changed';
 BEGIN PERFORM public.recover_runaway_pet_with_payment(u,p,241,0); RAISE EXCEPTION 'Expected duplicate rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'That Delta has not run away.' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=9759 FROM public.wallets WHERE user_id=u);
 INSERT INTO public.pets(user_id,name,line,species,stage,location,ran_away,runaway_at)
 VALUES(u,'Registry failure fixture','fire','kithna_magmado','hatchling','storage',true,now()) RETURNING id INTO egg;
 BEGIN PERFORM public.recover_runaway_pet_with_payment(u,egg,241,0); RAISE EXCEPTION 'Expected injected restoration failure';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'QA forced restoration failure' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=9759 FROM public.wallets WHERE user_id=u), 'A failed restoration charged Dots';
 ASSERT (SELECT ran_away FROM public.pets WHERE id=egg);
 -- Failed sale cannot remove an egg or keep an archive without payment.
 INSERT INTO public.pets(user_id,name,line,species,stage,location)
 VALUES(other,'Ember Egg','fire','kithna_magmado','egg','storage') RETURNING id INTO egg;
 DELETE FROM public.wallets WHERE user_id=other;
 BEGIN PERFORM public.registry_sell_egg(other,egg); RAISE EXCEPTION 'Expected sale wallet rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Player wallet not found.' THEN RAISE; END IF; END;
 ASSERT EXISTS(SELECT 1 FROM public.pets WHERE id=egg);
 ASSERT NOT EXISTS(SELECT 1 FROM public.registry_sold_eggs WHERE id=egg);
 INSERT INTO public.wallets(user_id,dots,crystals) VALUES(other,10000,10);
 -- Unknown and protected species cannot sell, even by direct backend RPC.
 INSERT INTO public.pets(user_id,name,line,species,stage,location)
 VALUES(u,'Prismatic Egg','fire','fire_starter','egg','storage') RETURNING id INTO egg;
 BEGIN PERFORM public.registry_sell_egg(u,egg); RAISE EXCEPTION 'Expected unpriced egg rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'This egg has no approved Registry price.' THEN RAISE; END IF; END;
 ASSERT EXISTS(SELECT 1 FROM public.pets WHERE id=egg);
 ASSERT (SELECT dots=9759 FROM public.wallets WHERE user_id=u);
 -- Sell six unique eggs. Cross-owner and favorite protection are checked first.
 FOR i IN 1..6 LOOP
   egg:=gen_random_uuid();
   INSERT INTO public.pets(id,user_id,name,line,species,stage,location) VALUES(egg,u,'Ember Egg','fire','kithna_magmado','egg','storage');
   IF i=1 THEN
     BEGIN PERFORM public.registry_sell_egg(other,egg); RAISE EXCEPTION 'Expected egg owner rejection';
     EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Egg is no longer available.' THEN RAISE; END IF; END;
     UPDATE public.pets SET is_favorite=true WHERE id=egg;
     BEGIN PERFORM public.registry_sell_egg(u,egg); RAISE EXCEPTION 'Expected favorite rejection';
     EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'This egg cannot be sold.%' THEN RAISE; END IF; END;
     ASSERT (SELECT is_favorite FROM public.pets WHERE id=egg);
     UPDATE public.pets SET is_favorite=false WHERE id=egg;
   END IF;
   PERFORM public.registry_sell_egg(u,egg);
   ASSERT NOT EXISTS(SELECT 1 FROM public.pets WHERE id=egg);
   ASSERT EXISTS(SELECT 1 FROM public.registry_sold_eggs WHERE id=egg AND seller_id=u);
   BEGIN PERFORM public.registry_sell_egg(u,egg); RAISE EXCEPTION 'Expected duplicate sale rejection';
   EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Egg is no longer available.' THEN RAISE; END IF; END;
   UPDATE public.registry_adoption_schedule SET next_due_at=now()-interval '1 minute';
   IF i<=5 THEN
     ASSERT public.registry_publish_adoption(egg,${candidate});
     ASSERT NOT public.registry_publish_adoption(egg,${candidate});
   ELSE
     ASSERT NOT public.registry_publish_adoption(egg,${candidate}), 'More than five listings';
   END IF;
 END LOOP;
 ASSERT (SELECT count(*)=5 FROM public.registry_adoptions WHERE adopted_at IS NULL);
 ASSERT (SELECT dots=12759 FROM public.wallets WHERE user_id=u), 'Six rare eggs pay 3000 Dots';
 ASSERT (SELECT bool_and(cost_dots=370) FROM public.registry_adoptions WHERE adopted_at IS NULL), 'Raw HP counts once for adoption price';
 SELECT id INTO listing FROM public.registry_adoptions WHERE adopted_at IS NULL ORDER BY slot LIMIT 1;
 -- Fill recipient storage, prove failure preserves the listing and wallet.
 INSERT INTO public.pets(user_id,line,species,stage,location)
   SELECT other,'fire','kithna_magmado','hatchling','storage' FROM generate_series(1,30);
 BEGIN PERFORM public.registry_adopt_kith(other,listing); RAISE EXCEPTION 'Expected capacity rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Kith storage is full.%' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=10000 FROM public.wallets WHERE user_id=other);
 INSERT INTO public.pets(user_id,line,species,stage,location,ran_away,runaway_at)
 VALUES(other,'fire','kithna_magmado','hatchling','storage',true,now()) RETURNING id INTO egg;
 BEGIN PERFORM public.recover_runaway_pet_with_payment(other,egg,241,0); RAISE EXCEPTION 'Expected recovery capacity rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Kith storage is full.%' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=10000 FROM public.wallets WHERE user_id=other);
 ASSERT EXISTS(SELECT 1 FROM public.registry_adoptions WHERE id=listing AND adopted_at IS NULL);
 -- A failed debit preserves stock and does not create a Kith.
 UPDATE public.wallets SET dots=0 WHERE user_id=u;
 BEGIN PERFORM public.registry_adopt_kith(u,listing); RAISE EXCEPTION 'Expected adoption funds rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Not enough Dots or wallet unavailable.' THEN RAISE; END IF; END;
 ASSERT EXISTS(SELECT 1 FROM public.registry_adoptions WHERE id=listing AND adopted_at IS NULL);
 UPDATE public.wallets SET dots=12759 WHERE user_id=u;
 UPDATE public.registry_adoptions SET candidate=jsonb_set(candidate,'{pet,name}','"Adoption failure fixture"'::jsonb) WHERE id=listing;
 BEGIN PERFORM public.registry_adopt_kith(u,listing); RAISE EXCEPTION 'Expected adoption insertion failure';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'QA forced adoption failure' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=12759 FROM public.wallets WHERE user_id=u);
 ASSERT EXISTS(SELECT 1 FROM public.registry_adoptions WHERE id=listing AND adopted_at IS NULL);
 UPDATE public.registry_adoptions SET candidate=jsonb_set(candidate,'{pet,name}','"Adoption fixture"'::jsonb) WHERE id=listing;
 egg := (public.registry_adopt_kith(u,listing)->>'pet_id')::uuid;
 ASSERT (SELECT user_id=u AND location='storage' AND stage='hatchling' AND NOT is_active FROM public.pets WHERE id=egg);
 ASSERT (SELECT hp_max=12 AND atk=7 AND def=6 AND spd=6 AND magi=6 AND mana=6 FROM public.pets WHERE id=egg), 'SQL stats match published raw components';
 ASSERT (SELECT count(*)=4 FROM public.registry_adoptions WHERE adopted_at IS NULL);
 ASSERT (SELECT dots=12389 FROM public.wallets WHERE user_id=u);
 ASSERT (SELECT jsonb_agg(to_jsonb(m)) FROM public.pet_mutations m WHERE pet_id=egg)
   = (SELECT related->'mutations' FROM public.registry_sold_eggs WHERE id=egg);
 BEGIN PERFORM public.registry_adopt_kith(u,listing); RAISE EXCEPTION 'Expected duplicate adoption rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'This Kith has already been adopted.' THEN RAISE; END IF; END;
 ASSERT (SELECT dots=12389 FROM public.wallets WHERE user_id=u);
 RAISE NOTICE 'PASS recovery identity/ownership/payment/duplicate; sale ownership/favorite/duplicate; five-slot cap; storage failure; adoption ownership/duplicate/mutation preservation.';
END $$; ROLLBACK;`);

(async()=>{
  const u=randomUUID(), other=randomUUID(), egg=randomUUID();
  const listing=sql(`BEGIN; INSERT INTO auth.users(id) VALUES('${u}'),('${other}');
    INSERT INTO public.profiles(user_id) VALUES('${u}'),('${other}') ON CONFLICT DO NOTHING;
    INSERT INTO public.wallets(user_id,dots,crystals) VALUES('${u}',10000,0),('${other}',10000,0) ON CONFLICT(user_id) DO UPDATE SET dots=10000;
    INSERT INTO public.pets(id,user_id,line,species,stage,location) VALUES('${egg}','${u}','fire','kithna_magmado','egg','storage');
    SELECT public.registry_sell_egg('${u}','${egg}');
    UPDATE public.registry_adoption_schedule SET next_due_at=now()-interval '1 minute';
    SELECT public.registry_publish_adoption('${egg}',${candidate});
    SELECT id FROM public.registry_adoptions WHERE egg_id='${egg}'; COMMIT;`).split('\n').at(-1);
  assert(/^[0-9a-f-]{36}$/.test(listing));
  const results=await Promise.all([u,other].map(id=>concurrent(`BEGIN; SELECT public.registry_adopt_kith('${id}','${listing}'); SELECT pg_sleep(0.2); COMMIT;`)));
  assert.equal(results.filter(r=>r.code===0).length,1,JSON.stringify(results));
  assert(results.find(r=>r.code!==0).err.includes('already been adopted'));
  assert.equal(sql(`SELECT count(*) FROM public.pets WHERE id='${egg}' AND user_id IN ('${u}','${other}')`),'1');
  assert.equal(sql(`SELECT sum(dots) FROM public.wallets WHERE user_id IN ('${u}','${other}')`),'20130');
  const permissions=sql(`SELECT has_function_privilege('authenticated','public.registry_adopt_kith(uuid,uuid)','EXECUTE') OR has_function_privilege('anon','public.registry_sell_egg(uuid,uuid)','EXECUTE') OR has_table_privilege('authenticated','public.registry_adoptions','SELECT')`);
  assert.equal(permissions,'f');
  const runaway=randomUUID(), saleEgg=randomUUID();
  sql(`INSERT INTO public.pets(id,user_id,line,species,stage,location,ran_away,runaway_at)
    VALUES('${runaway}','${u}','fire','kithna_magmado','hatchling','storage',true,now());
    INSERT INTO public.pets(id,user_id,line,species,stage,location)
    VALUES('${saleEgg}','${u}','fire','kithna_magmado','egg','storage');`);
  const beforeRecovery=Number(sql(`SELECT dots FROM public.wallets WHERE user_id='${u}'`));
  const recoveries=await Promise.all([1,2].map(()=>concurrent(`BEGIN; SET LOCAL request.jwt.claim.role='service_role'; SELECT * FROM public.recover_runaway_pet_with_payment('${u}','${runaway}',241,0); SELECT pg_sleep(0.2); COMMIT;`)));
  assert.equal(recoveries.filter(r=>r.code===0).length,1,JSON.stringify(recoveries));
  assert.equal(Number(sql(`SELECT dots FROM public.wallets WHERE user_id='${u}'`)),beforeRecovery-241);
  const sales=await Promise.all([1,2].map(()=>concurrent(`SELECT public.registry_sell_egg('${u}','${saleEgg}')`)));
  assert.equal(sales.filter(r=>r.code===0).length,1,JSON.stringify(sales));
  sql(`UPDATE public.registry_adoption_schedule SET next_due_at=now()-interval '1 minute'`);
  const publishes=await Promise.all([1,2].map(()=>concurrent(`SELECT public.registry_publish_adoption('${saleEgg}',${candidate})`)));
  assert(publishes.every(r=>r.code===0));
  assert.equal(publishes.filter(r=>r.out.trim()==='t').length,1,'Exactly one worker publishes');
  assert.equal(sql(`SELECT public.registry_next_adoption_egg() IS NULL`),'t','No generation before next daily interval');
  // Consume the synthetic listing so repeated runs do not fill the shared pool.
  sql(`SELECT public.registry_adopt_kith('${u}',id) FROM public.registry_adoptions WHERE egg_id='${saleEgg}' AND adopted_at IS NULL`);
  console.log('PASS: real PostgreSQL recovery/sale/adoption rollback, duplicate/ownership/capacity rules, five-slot cap, mutation preservation, concurrent adoption (one winner), backend-only permissions. Synthetic data only in '+db);
})().catch(e=>{console.error(e);process.exitCode=1;});
