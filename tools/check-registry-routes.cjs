// HTTP contracts and real generation helpers, with only database/auth boundaries mocked.
const assert=require('node:assert/strict');
const path=require('node:path');
const Module=require('node:module');
const backendRequire=Module.createRequire(path.resolve('backend/server/package.json'));
backendRequire('tsx/cjs');
const user='11111111-1111-4111-8111-111111111111';
const id='22222222-2222-4222-8222-222222222222';
let calls=[], queryCalls=[], rpcError=null, rpcResult={success:true};
const egg={id,user_id:user,name:'Ember Egg',species:'kithna_magmado',line:'fire',stage:'egg',location:'storage',is_favorite:false,ran_away:false,runaway_at:null,
  personality_id:'33333333-3333-4333-8333-333333333333',personality_key:'brave',passive_trait_id:'44444444-4444-4444-8444-444444444444',passive_trait_key:'fixture'};
let rows={pets:[egg],hatchery_slots:[],party_slots:[],legendary_kith_event_state:[],registry_adoptions:[],aliune_signal_reports:null};
const db={
  rpc:async(name,args)=>{calls.push({name,args});return {data:rpcResult,error:rpcError}},
  from(table){let single=false;const q={then(resolve,reject){return Promise.resolve({data:single?(Array.isArray(rows[table])?rows[table][0]??null:rows[table]):rows[table]??[],error:null}).then(resolve,reject)}};
    for(const method of ['select','eq','is','or','order','limit','maybeSingle'])q[method]=(...args)=>{queryCalls.push({table,method,args});if(method==='maybeSingle')single=true;return q};return q;},
};
const load=Module._load;
Module._load=function(name,parent,...rest){
  if(name.endsWith('/supabaseAdmin'))return {supabaseAdmin:db};
  if(name.endsWith('/logger'))return {logger:{error(){},warn(){},info(){},debug(){}}};
  if(name.endsWith('/middleware/auth'))return {requireUser(req,res,next){next?.()}};
  if(name.endsWith('/env.server'))return {env:{NODE_ENV:'test',SUPABASE_URL:'http://127.0.0.1',SUPABASE_SERVICE_ROLE_KEY:'test'}};
  return load.call(this,name,parent,...rest);
};
const base='../backend/server/src/routes/cities/kithna/';
const {registryExchangeRouter:router}=require(base+'registryExchange.ts');
const {buildRegistryCandidate,registryHatchDefinition,processRegistryAdoptionQueue,registryEggPrice}=require(base+'registryAdoptions.ts');
async function request(route,method,body){
  const layer=router.stack.find(l=>l.route?.path===route&&l.route.methods[method]);assert(layer);
  let status=200,payload;await layer.route.stack[0].handle({body,user:{id:user}},{status(s){status=s;return this},json(data){payload=data;return this}});return {status,payload};
}
(async()=>{
  assert(router.stack.some(layer=>!layer.route),'Existing authentication middleware required');
  for(const body of [{},{eggId:'bad'},{eggId:id,price:999},{eggId:id,quantity:-1},{eggId:id,userId:'other'}])assert.equal((await request('/sell','post',body)).status,400);
  for(const body of [{},{listingId:'bad'},{listingId:id,cost:0},{listingId:id,userId:user}])assert.equal((await request('/adopt','post',body)).status,400);
  assert.equal(calls.length,0,'Invalid requests cannot call privileged RPCs');
  assert.equal((await request('/eggs','get')).payload.eggs[0].sale_dots,500);
  assert.equal(registryEggPrice({...egg,species:'fire_starter'}),null);
  assert.equal(registryEggPrice({...egg,species:'unknown'}),null);
  assert(queryCalls.some(q=>q.table==='pets'&&q.method==='eq'&&q.args[0]==='user_id'&&q.args[1]===user));
  assert.equal(calls.length,0,'Listing eggs does not mutate');
  rows.legendary_kith_event_state=[{egg_pet_id:id}];
  assert.equal((await request('/sell','post',{eggId:id})).status,409);assert.equal(calls.length,0);
  rows.legendary_kith_event_state=[];
  assert.equal((await request('/sell','post',{eggId:id})).status,200);
  assert.deepEqual(calls.at(-1),{name:'registry_sell_egg',args:{p_user_id:user,p_egg_id:id}});
  rpcError={code:'P0001',message:'This Kith has already been adopted.'};
  assert.equal((await request('/adopt','post',{listingId:id})).status,409);
  rpcError={code:'XX000',message:'private SQL detail'};
  const failed=await request('/adopt','post',{listingId:id});assert.equal(failed.status,503);assert(!JSON.stringify(failed).includes('private SQL'));
  rpcError=null;rpcResult={success:false};assert.equal((await request('/adopt','post',{listingId:id})).status,503);
  const count=calls.length;await request('/adoptions','get');assert.equal(calls.length,count,'Page reads cannot generate stock');
  assert.equal(registryHatchDefinition({...egg,species:'not-a-species',name:'unknown'}),null);
  const definition=registryHatchDefinition(egg);assert(definition);
  const generated=await buildRegistryCandidate(egg);
  assert.equal(generated.pet.species,egg.species);assert.equal(generated.pet.stage,'hatchling');assert.equal(generated.pet.level,1);
  assert.equal(Object.values(generated.iv).reduce((a,b)=>a+b,0),definition.allocation);
  assert.equal(generated.pet.hp_max,Math.max(1,(definition.base.hp+generated.iv.hp)*2));
  assert.equal(generated.pet.passive_trait_id,egg.passive_trait_id);assert.equal(generated.pet.personality_id,egg.personality_id);
  assert.equal(definition.allocation,7);
  rows.passive_traits=[{effects:{spd:-100,atk:-100}}];
  const weak=await buildRegistryCandidate({...egg,growth_strong_stats:['def'],growth_weak_stat:'spd'});
  assert.equal(weak.pet.spd,1);assert.equal(weak.pet.atk,0);
  assert.equal(weak.pet.def,definition.base.def+weak.iv.def+2);
  assert.equal(weak.raw_stats.hp*2 || 1,weak.pet.hp_max);
  rpcResult=null;const prior=calls.length;await processRegistryAdoptionQueue();assert.equal(calls.length,prior+1,'Idle scheduler does not publish');
  console.log('PASS: strict route inputs/server-owned prices and ownership IDs, protected egg exclusion, safe errors, read-only listings, existing generation/stat helpers, seven-IV budget, growth/passive stats and Speed floor, idle scheduler. Database/auth boundaries mocked.');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{Module._load=load});
