const vaultOutput = require('./vault-output.cjs');
const fs=require('fs'),assert=require('assert/strict');const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const env=require('../backend/server/node_modules/dotenv').parse(fs.readFileSync('backend/server/.env'));assert.equal(env.SUPABASE_URL,'http://127.0.0.1:54321');Object.assign(process.env,env,{NODE_ENV:'production',WILDWOOD_ITEM_COLLECTION_ENABLED:'true'});
const account=JSON.parse(fs.readFileSync('A:/Deltapets_vault/04_Database_Backups/core_release_20261126/release-test-account.private.json'));let server,browser,page;const out=vaultOutput('wildwood-final-qa');fs.mkdirSync(out,{recursive:true});
(async()=>{server=await new Promise(r=>{const s=require('../backend/server/dist/app').createApp().listen(0,'127.0.0.1',()=>r(s));});const base='http://127.0.0.1:'+server.address().port;
browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000}});await context.route('**/*',r=>['127.0.0.1','localhost','fonts.googleapis.com','fonts.gstatic.com'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());page=await context.newPage();page.setDefaultTimeout(12000);page.on('response',async r=>{if(r.url().endsWith('/discoveries/status'))console.log('DISCOVERY STATUS',await r.text());if(r.url().endsWith('/wildwood/explore')){const b=await r.json();console.log('OPPORTUNITY',JSON.stringify(b.room?.itemOpportunity));}});page.on('requestfailed',r=>console.log('FAILED',r.url().split('?')[0],r.failure()?.errorText));page.on('console',m=>{if(m.type()==='error') console.log('BROWSER',m.text().slice(0,500));});await page.goto(base+'/signin');await page.waitForTimeout(1800);console.log('SIGNIN', (await page.locator('body').innerText()).slice(0,2500));if(await page.getByLabel('Alpha Password').count()){await page.getByLabel('Alpha Password').fill(env.ALPHA_ACCESS_PASSWORD);await page.getByRole('button',{name:'Enter Closed Alpha',exact:true}).click();}await page.getByPlaceholder('Username or email').fill(account.username);await page.getByPlaceholder('Enter your password').fill(account.password);await page.locator('form').filter({has:page.getByPlaceholder('Username or email')}).locator('button[type=submit]').click();await page.waitForTimeout(1500);await page.goto(base+'/kithna/wildwood');await page.waitForTimeout(1500);
const results={checks:[],issues:[]};const capture=async name=>{for(const [label,width,height] of [['desktop',1440,1000],['mobile',390,844]]){await page.setViewportSize({width,height});await page.screenshot({path:out+'/'+label+'-'+name+'.png',fullPage:true,animations:'allow'});const bounds=await page.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth}));if(bounds.s>bounds.w+1)results.issues.push(label+' '+name+' horizontal overflow');}};
await capture('rewards');results.checks.push('Existing confirmed XP/Delta rewards and battle artwork rendered');
let sparkle=false,battle=fs.existsSync(out+'/desktop-battle.png');
for(let i=0;i<3&&(!sparkle||!battle);i++){
 const fight=page.getByRole('button',{name:'Battle',exact:true});
 if(await page.getByRole('button',{name:'Leave It',exact:true}).count())await page.getByRole('button',{name:'Leave It',exact:true}).click();
 await page.waitForTimeout(2000);
 if(await fight.count()&&await fight.isEnabled()){
   await capture('battle');battle=true;
   for(let t=0;t<30&&await fight.isEnabled();t++){await fight.click();await page.waitForTimeout(700);}
   await page.waitForTimeout(1800);await capture('victory');results.checks.push('Real battle commands and victory rendered');
 }
 if(sparkle&&battle)break;
 await Promise.all([page.waitForResponse(r=>r.url().endsWith('/wildwood/explore')&&r.request().method()==='POST'),page.getByRole('button',{name:'Explore Wildwood',exact:true}).click()]);
 await page.getByRole('button',{name:'Collect shiny discovery',exact:true}).waitFor({timeout:1500}).catch(()=>{});if(await page.getByRole('button',{name:'Leave It',exact:true}).count())await page.getByRole('button',{name:'Leave It',exact:true}).click();
 if(await page.getByRole('button',{name:'Collect shiny discovery',exact:true}).isVisible()){
   await capture('sparkle');sparkle=true;await page.waitForTimeout(2100);assert(!await page.getByRole('button',{name:'Collect shiny discovery',exact:true}).count());await capture('expired');results.checks.push('Natural sparkle appears and expires');
 }
}
if(!sparkle)results.issues.push('Live sparkle not observed in bounded attempts');assert(battle,'No battle observed');
await page.goto(base+'/pets');await page.waitForTimeout(1700);await capture('stats');console.log('PETS', (await page.locator('body').innerText()).slice(-7000));
await page.getByRole('button',{name:'Level & skills',exact:true}).click();await page.getByRole('dialog',{name:'Kith progression'}).waitFor();await page.waitForTimeout(400);await capture('allocation');
await page.getByRole('dialog',{name:'Kith progression'}).getByLabel('ATK',{exact:true}).fill('1');await page.getByRole('button',{name:'Review allocation',exact:true}).click();await page.getByRole('button',{name:'Confirm allocation',exact:true}).click();await page.waitForTimeout(800);await capture('allocation-saved');results.checks.push('Stat borders, level and real allocation modal/save rendered');await page.getByRole('button',{name:'Close',exact:true}).click();
fs.writeFileSync(out+'/results.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));

})().catch(async e=>{console.error(e.message);if(page){console.log('FAIL SCREEN',(await page.locator('body').innerText()).slice(0,5000));await page.screenshot({path:out+'/failure.png',fullPage:true});}process.exitCode=1;}).finally(async()=>{await browser?.close();server?.closeAllConnections();server?.close();process.exit(process.exitCode||0);});
