const vaultOutput = require('./vault-output.cjs');
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),os=require('os'),crypto=require('crypto');
const {execFileSync}=require('child_process');
assert.equal(os.hostname().toLowerCase(),'aska');
assert(execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim().startsWith('npipe://'));
const container='supabase_db_deltapets';
const info=JSON.parse(execFileSync('docker',['inspect',container],{encoding:'utf8'}))[0];assert.equal(info.Name,'/'+container);assert(info.State.Running);
const sql=input=>execFileSync('docker',['exec','-i',container,'sh','-c','PGPASSWORD="$POSTGRES_PASSWORD" exec psql -w -U supabase_admin -d postgres -X -At -v ON_ERROR_STOP=1'],{input,encoding:'utf8',stdio:'pipe'}).trim();
const version='20261212210000',file='supabase/migrations/'+version+'_kith_calculated_speed_minimum.sql';
assert.equal(sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='${version}'`),'0','Already applied; stop for verification');
const backupDir=path.join(os.homedir(),'AppData','Local','DeltaPets','backups','wildwood-'+Date.now());fs.mkdirSync(backupDir,{recursive:true});
const dump=path.join(backupDir,'aska-before-progression.dump');
const fd=fs.openSync(dump,'wx');try{execFileSync('docker',['exec',container,'sh','-c','PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dump -w -U supabase_admin -d postgres -Fc'],{stdio:['ignore',fd,'pipe']});}finally{fs.closeSync(fd);}
assert(fs.statSync(dump).size>0);
const listing=execFileSync('docker',['exec','-i',container,'pg_restore','--list'],{input:fs.readFileSync(dump),encoding:'utf8',maxBuffer:20*1024*1024});assert(listing.includes('TABLE DATA public pets'));fs.writeFileSync(path.join(backupDir,'archive-list.txt'),listing);
const fingerprint=()=>sql("SELECT md5(coalesce(string_agg(rowdata,'' ORDER BY rowdata),'')) FROM ("+['profiles','pets','pet_stats','pet_stat_allocations','inventory','wildwood_rooms','pet_battle_results','pet_skills'].map(t=>`SELECT '${t}'||to_jsonb(t)::text rowdata FROM public.${t} t`).join(' UNION ALL ')+") rows");
const before=fingerprint(),migration=fs.readFileSync(file,'utf8');
fs.writeFileSync(path.join(backupDir,'migration.sql'),migration);
sql(migration.replace(/COMMIT;\s*$/,()=>`INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('${version}','kith_calculated_speed_minimum',ARRAY['${migration.replaceAll("'","''")}']);\nNOTIFY pgrst, 'reload schema';\nCOMMIT;`));
assert.equal(fingerprint(),before,'Player rows changed');assert.equal(sql('SELECT public.kith_progression_readiness()'),'2');
for(const fn of ['calculate_pet_combat_stats(uuid)','commit_solen_lowform(uuid,uuid,text,text)','settle_wildwood_victory_rewards(uuid,uuid)','kith_progression_readiness()']){
assert.equal(sql(`SELECT has_function_privilege('authenticated','public.${fn}','EXECUTE')`),'f');assert.equal(sql(`SELECT has_function_privilege('service_role','public.${fn}','EXECUTE')`),'t');}
const result={status:'PASS',scope:'ASKA local Docker only',backup:dump,backupBytes:fs.statSync(dump).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(dump)).digest('hex'),migration:version,readiness:2,playerRowsUnchanged:true,serviceOnlyPermissions:true};
fs.writeFileSync(vaultOutput('wildwood-speed-local-application.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
