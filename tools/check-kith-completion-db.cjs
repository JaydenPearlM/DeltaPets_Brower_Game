// Approved isolated tests only. Fresh loopback cluster; never reads project secrets.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,execFile}=require('node:child_process');
const run=require('node:util').promisify(execFile);
const bin=process.argv[2]; assert(bin,'PostgreSQL bin required');
const exe=n=>path.join(bin,n+(process.platform==='win32'?'.exe':''));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kith-completion-'));
const args=['-X','-q','-At','-h','127.0.0.1','-p','55447','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'];
const sql=input=>execFileSync(exe('psql'),args,{input,encoding:'utf8',stdio:'pipe'}).trim();
const parallel=input=>run(exe('psql'),[...args,'-c',input]);
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const user=id(1),pet=id(2),enemy=id(3),other=id(4);
let started=false,serial=100;
const migration=file=>sql(fs.readFileSync('supabase/migrations/'+file,'utf8'));
const state=()=>JSON.parse(sql(`SELECT to_jsonb(p) FROM pets p WHERE id='${pet}'`));
const balance=element=>Number(sql(`SELECT coalesce(sum(qty),0) FROM inventory JOIN item_defs ON item_id=id WHERE user_id='${user}' AND slug='${element}-delta'`));
function room(status='victory',element='fire',version=true){
  const roomId=id(++serial),payload={xpRewardVersion:2,recordBattleStats:true,...(version?{deltaRewardVersion:1}:{}),battle:{id:roomId,status,participants:[
    {id:pet,sourcePetId:pet,side:'player',hpCur:status==='defeat'?0:6,defeated:status==='defeat'},
    {id:enemy,side:'enemy',element,level:1,hpCur:status==='victory'?0:10,defeated:status==='victory'},
  ]}};
  sql(`INSERT INTO wildwood_rooms VALUES('${roomId}','${user}','${roomId}','${status==='active'?'unresolved':'resolved'}','corrupted_battle','${JSON.stringify(payload)}');
    INSERT INTO pet_battle_results VALUES('${roomId}','${pet}','${user}','${status}')`);
  return roomId;
}
const settle=roomId=>`SELECT settle_wildwood_victory_rewards('${user}','${roomId}')`;
const seeded=(seed,command)=>`SELECT setseed(${seed}); ${command}`;
const allocate=(request,hp=1)=>`SELECT allocate_level2_stats('${user}','${pet}','${id(request)}','{"hp":${hp},"atk":0,"def":0,"spd":0,"magi":0,"mana":0}')`;
(async()=>{
  execFileSync(exe('initdb'),['-D',dir,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'],{stdio:'pipe'});
  execFileSync(exe('pg_ctl'),['-D',dir,'-l',path.join(dir,'server.log'),'-o','-h 127.0.0.1 -p 55447','-w','start'],{stdio:'ignore'});started=true;
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE profiles(user_id uuid PRIMARY KEY);
    CREATE TABLE pets(id uuid PRIMARY KEY,user_id uuid,name text DEFAULT 'Solen',species text DEFAULT 'light_starter',line text DEFAULT 'light',stage text DEFAULT 'hatchling',
      level integer DEFAULT 1 CONSTRAINT pets_level_check CHECK(level BETWEEN 0 AND 10),xp integer DEFAULT 0,unspent_points integer DEFAULT 0,
      hp_max integer DEFAULT 6,hp_cur integer DEFAULT 6,atk integer DEFAULT 3,def integer DEFAULT 0,spd integer DEFAULT 6,magi integer DEFAULT 2,mana integer DEFAULT 3,
      growth_strong_stats text[] DEFAULT ARRAY['hp'],growth_weak_stat text DEFAULT 'atk',passive_trait_id uuid,passive_trait_key text,
      is_active boolean DEFAULT true,ran_away boolean DEFAULT false,personality text DEFAULT 'individual',preferences jsonb DEFAULT '{"food":"learned"}');
    CREATE TABLE pet_stats(pet_id uuid PRIMARY KEY,base_hp integer,base_atk integer,base_def integer,base_spd integer,base_magi integer,base_mana integer,base_total integer);
    CREATE TABLE pet_stat_allocations(pet_id uuid,level integer CONSTRAINT pet_stat_allocations_level_check CHECK(level BETWEEN 1 AND 10),
      hp integer DEFAULT 0,atk integer DEFAULT 0,def integer DEFAULT 0,spd integer DEFAULT 0,magi integer DEFAULT 0,mana integer DEFAULT 0,UNIQUE(pet_id,level));
    CREATE TABLE passive_traits(id uuid PRIMARY KEY,key text UNIQUE,is_active boolean,effects jsonb);
    CREATE TABLE item_defs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),slug text UNIQUE);
    CREATE TABLE inventory(user_id uuid,item_id uuid,qty integer CHECK(qty>=0),PRIMARY KEY(user_id,item_id));
    CREATE TABLE skill_defs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),slug text UNIQUE,name text,description text,required_level integer,requirements jsonb);
    CREATE TABLE pet_skills(pet_id uuid,skill_id uuid,equipped boolean,unlocked_at timestamptz DEFAULT now(),PRIMARY KEY(pet_id,skill_id));
    CREATE TABLE wildwood_expeditions(id uuid PRIMARY KEY,user_id uuid);
    CREATE TABLE wildwood_rooms(id uuid PRIMARY KEY,expedition_id uuid,battle_id uuid UNIQUE,status text,event_kind text,event_payload jsonb);
    CREATE TABLE pet_battle_results(battle_id uuid,pet_id uuid,user_id uuid,result text,PRIMARY KEY(battle_id,pet_id));
    CREATE VIEW admin_user_starters WITH(security_invoker=true) AS SELECT CASE WHEN stage='lowform' AND species='light_starter' THEN 'Solkit'::text ELSE name END AS name FROM pets;
    INSERT INTO profiles VALUES('${user}'),('${other}');
    INSERT INTO pets(id,user_id) VALUES('${pet}','${user}');
    INSERT INTO pet_stats VALUES('${pet}',1,3,0,4,1,1,10);
    INSERT INTO pet_stat_allocations VALUES('${pet}',1,2,0,0,2,1,2);
    INSERT INTO wildwood_expeditions VALUES('${user}','${user}');
    INSERT INTO item_defs(slug) SELECT e||'-delta' FROM unnest(ARRAY['water','fire','earth','air','ice','storm','light','shadow']) e;
    GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA public TO service_role;`);
  migration('20261104165826_wildwood_victory_progression.sql');
  migration('20261114122157_wildwood_party_victory_xp.sql');
  migration('20261116161401_level2_skill_learning_and_allocation.sql');
  const before=state();
  migration('20261212200000_kith_progression_and_delta_rewards.sql');
  migration('20261212210000_kith_calculated_speed_minimum.sql');
  assert.deepEqual(state(),before,'Migration must not rewrite existing players');
  assert.equal(sql('SELECT kith_progression_readiness()'),'2');
  const {calculateKithStats}=require('../backend/server/dist/shared/pets/statCalculation');
  const base={hp:1,atk:3,def:0,spd:4,magi:1,mana:1},iv={hp:2,atk:0,def:0,spd:2,magi:1,mana:2};
  for(const strong of [[],['hp'],['hp','magi']]) for(const weak of [null,'atk']){
    sql(`UPDATE pets SET growth_strong_stats=ARRAY[${strong.map(s=>`'${s}'`).join(',')}]::text[],growth_weak_stat=${weak?`'${weak}'`:'NULL'} WHERE id='${pet}'`);
    const actual=JSON.parse(sql(`SELECT calculate_pet_combat_stats('${pet}')`));
    const expected=calculateKithStats(base,iv,strong,weak);
    assert.deepEqual(actual,{...expected.total,hp_max:expected.hpMax,mp_max:expected.mpMax});
  }
  sql(`UPDATE pet_stats SET base_spd=0 WHERE pet_id='${pet}'; UPDATE pets SET growth_strong_stats=ARRAY[]::text[],growth_weak_stat='spd' WHERE id='${pet}'`);
  assert.equal(JSON.parse(sql(`SELECT calculate_pet_combat_stats('${pet}')`)).spd,1);
  sql(`UPDATE pet_stats SET base_spd=4 WHERE pet_id='${pet}'`);
  sql(`UPDATE pets SET growth_strong_stats=ARRAY[]::text[],growth_weak_stat='def' WHERE id='${pet}'`);
  assert.equal(JSON.parse(sql(`SELECT calculate_pet_combat_stats('${pet}')`)).def,0);
  sql(`INSERT INTO passive_traits VALUES('${id(900)}','test',true,'{"mana":1,"atk":2}');
    UPDATE pets SET passive_trait_id='${id(900)}' WHERE id='${pet}'`);
  const passiveExpected=calculateKithStats(base,iv,[],'def',{mana:1,atk:2});
  assert.deepEqual(JSON.parse(sql(`SELECT calculate_pet_combat_stats('${pet}')`)),{...passiveExpected.total,hp_max:passiveExpected.hpMax,mp_max:passiveExpected.mpMax});
  sql(`UPDATE pets SET passive_trait_id=NULL,growth_strong_stats=ARRAY['hp'],growth_weak_stat='atk',xp=75 WHERE id='${pet}'`);
  let hit,miss;
  for(const seed of [-1,-0.5,0,0.5,1]){ const roll=Number(sql(seeded(seed,'SELECT random()')));if(roll<0.7)hit=seed;else miss=seed; }
  assert.notEqual(hit,undefined);assert.notEqual(miss,undefined);
  const firstRoom=room();
  const first=JSON.parse(sql(seeded(hit,settle(firstRoom))));
  assert.equal(first.xp[0].level,2);assert.equal(first.xp[0].pointsEarned,1);
  assert.deepEqual(first.deltas,[{enemyId:enemy,element:'fire',slug:'fire-delta',amount:1}]);
  const replay=await Promise.all(Array.from({length:8},()=>parallel(seeded(miss,settle(firstRoom)))));
  replay.forEach(r=>assert.deepEqual(JSON.parse(r.stdout),first));assert.equal(balance('fire'),1);assert.equal(state().xp,100);
  const missed=room('victory','water');
  assert.deepEqual(JSON.parse(sql(seeded(miss,settle(missed)))).deltas,[]);
  assert.deepEqual(JSON.parse(sql(seeded(hit,settle(missed)))).deltas,[]);assert.equal(balance('water'),0);
  for(const element of ['earth','air','ice','storm','light','shadow']){
    const reward=JSON.parse(sql(seeded(hit,settle(room('victory',element)))));
    assert.equal(reward.deltas[0].slug,element+'-delta');assert.equal(balance(element),1);
  }
  assert.deepEqual(JSON.parse(sql(seeded(hit,settle(room('victory','null_element'))))).deltas,[]);
  const rejectedBefore=state().xp;
  for(const status of ['defeat','active']) assert.throws(()=>sql(settle(room(status))));
  assert.equal(state().xp,rejectedBefore);
  const legacy=room('victory','fire',false);assert.deepEqual(JSON.parse(sql(seeded(hit,settle(legacy)))).deltas,[]);
  const broken=room();const xpBefore=state().xp;
  sql(`CREATE FUNCTION reject_delta() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected delta failure'; END $$;
    CREATE TRIGGER reject_delta BEFORE INSERT OR UPDATE ON inventory FOR EACH ROW EXECUTE FUNCTION reject_delta()`);
  assert.throws(()=>sql(seeded(hit,settle(broken))),/injected delta failure/);assert.equal(state().xp,xpBefore);
  assert.equal(sql(`SELECT event_payload ? 'xpRewards' FROM wildwood_rooms WHERE id='${broken}'`),'f');
  sql('DROP TRIGGER reject_delta ON inventory');sql(seeded(hit,settle(broken)));
  assert.throws(()=>sql(`SET ROLE authenticated; ${settle(broken)}`),/permission denied/);
  const allSpecies=require('../backend/server/dist/shared/pets/species/all-species').ALL_PET_SPECIES;
  for(const [index,species] of allSpecies.entries()){
    sql(`DELETE FROM pet_stat_allocations WHERE pet_id='${pet}' AND level>1;
      UPDATE pets SET species='${species.id}',line='${species.line??species.primaryElement}',level=2,unspent_points=1,
      hp_max=6,hp_cur=6,atk=3,def=0,spd=6,magi=2,mana=3 WHERE id='${pet}'`);
    const query=allocate(1000+index);
    const receipt=JSON.parse(sql(query));assert.equal(receipt.unspent_points,0);
    assert.equal(receipt.hp_max,12);assert.equal(receipt.hp_cur,6);
    assert.deepEqual(JSON.parse(sql(query)),receipt);
    assert.throws(()=>sql(allocate(2000+index)),/L2_POINTS/);
  }
  sql(`DELETE FROM pet_stat_allocations WHERE pet_id='${pet}' AND level>1;
    UPDATE pets SET species='light_starter',line='light',level=15,xp=10500,unspent_points=14,
    hp_max=6,hp_cur=2,atk=3,def=0,spd=6,magi=2,mana=3 WHERE id='${pet}';
    UPDATE inventory SET qty=20 WHERE user_id='${user}' AND item_id=(SELECT id FROM item_defs WHERE slug='light-delta');
    UPDATE wildwood_rooms SET status='resolved',event_payload=jsonb_set(event_payload,'{battle,status}','"defeat"') WHERE event_payload#>>'{battle,status}'='active'`);
  const evolve=`SELECT commit_solen_lowform('${user}','${pet}','light_starter','Solite')`;
  sql(`UPDATE pets SET level=14 WHERE id='${pet}'`);assert.equal(JSON.parse(sql(evolve)).success,false);assert.equal(balance('light'),20);
  sql(`UPDATE pets SET level=15 WHERE id='${pet}'`);
  assert.equal(JSON.parse(sql(evolve.replace(user,other))).success,false);
  sql(`UPDATE inventory SET qty=9 WHERE item_id=(SELECT id FROM item_defs WHERE slug='light-delta')`);
  assert.equal(JSON.parse(sql(evolve)).success,false);assert.equal(state().stage,'hatchling');
  sql(`UPDATE inventory SET qty=20 WHERE item_id=(SELECT id FROM item_defs WHERE slug='light-delta')`);
  sql(`INSERT INTO skill_defs(id,slug) VALUES('${id(901)}','preserved-test');
    INSERT INTO pet_skills(pet_id,skill_id,equipped) VALUES('${pet}','${id(901)}',true)`);
  const skillsBefore=sql(`SELECT to_jsonb(s) FROM pet_skills s WHERE pet_id='${pet}'`);
  const preserved=state(),ivBefore=sql(`SELECT to_jsonb(a) FROM pet_stat_allocations a WHERE pet_id='${pet}' AND level=1`);
  const evolutions=await Promise.all(Array.from({length:8},()=>parallel(evolve)));
  assert.equal(evolutions.filter(r=>JSON.parse(r.stdout).success).length,1);
  const evolved=JSON.parse(evolutions.find(r=>JSON.parse(r.stdout).success).stdout);
  assert.equal(evolved.pet.hp_max,12);assert.equal(evolved.pet.hp_cur,12);
  assert.equal(evolved.pet.mp_max,12);assert.equal(evolved.pet.mp_cur,12);
  assert.equal(balance('light'),10);assert.equal(state().name,'Solite');
  for(const key of ['id','user_id','species','level','xp','unspent_points','growth_strong_stats','growth_weak_stat','personality','preferences']) assert.deepEqual(state()[key],preserved[key]);
  assert.equal(sql(`SELECT to_jsonb(a) FROM pet_stat_allocations a WHERE pet_id='${pet}' AND level=1`),ivBefore);
  assert.equal(sql(`SELECT to_jsonb(s) FROM pet_skills s WHERE pet_id='${pet}'`),skillsBefore);
  assert.equal(sql(`SELECT base_hp||':'||base_atk||':'||base_def||':'||base_spd||':'||base_magi||':'||base_mana FROM pet_stats WHERE pet_id='${pet}'`),'2:5:0:6:2:2');
  assert.equal(sql('SELECT name FROM admin_user_starters'),'Solite');
  assert.equal(JSON.parse(sql(evolve)).success,false);assert.equal(balance('light'),10);
  assert.equal(JSON.parse(sql(allocate(9999))).hp_max,14,'Post-evolution allocation must not compound base growth');
  console.log('PASS real isolated PostgreSQL: migration preserves rows; TS/SQL six-combination parity; 25 XP level 1->2; 70% seeded hit/miss, every element, no rerolls, eight concurrent replays, defeat/active/Voidborne protection, atomic XP/Delta rollback, all 15 standard species allocation, Solite level/cost/ownership checks, concurrent evolution once, exact bases, full HP/MP, IV/progression/identity retention, naming view and post-evolution allocation.');
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>{
  if(started)execFileSync(exe('pg_ctl'),['-D',dir,'-m','fast','-w','stop'],{stdio:'pipe'});
  console.log('Stopped isolated test cluster: '+dir);
});
