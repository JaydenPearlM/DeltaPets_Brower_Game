// Offline browser fixtures only. No credentials, live API, database, or rewards.
// Uses the existing Vite dependency and an installed Chromium browser; installs nothing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const webRoot = path.resolve('frontend/web');
const webRequire = createRequire(path.join(webRoot, 'package.json'));
const ts = webRequire('typescript');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'registry-ui-'));
const fixture="export class ApiError extends Error {} window.__calls=[];window.__mode='success';let recovered=false,sold=false,adopted=false;\nconst egg={id:'11111111-1111-4111-8111-111111111111',name:'Ember Egg',species:'fire_starter',line:'fire',rarity:'rare',sale_dots:500};\nconst listing={id:'22222222-2222-4222-8222-222222222222',cost_dots:270,pet:{name:'Kindlekin',species:'fire_starter',line:'fire',level:1,hp_max:14,atk:5,def:4,spd:4,magi:4,mana:3}};\nexport async function apiFetch(url,options){window.__calls.push({url,options});if(!options){if(url.endsWith('/wallet'))return {wallet:{dots:recovered?9759:10000}};if(url.endsWith('/eggs'))return {eggs:sold?[]:[egg]};if(url.endsWith('/adoptions'))return {adoptions:adopted?[]:Array.from({length:window.__listingCount??1},(_,i)=>({...listing,id:i===0?listing.id:listing.id+i}))};return {entries:recovered?[]:[{pet_id:'test-kith',name:'Lost Fixture',level:4,bond:10,expires_at:new Date(Date.now()+3600000).toISOString(),dots_cost:241,crystals_cost:3}]};}\nawait new Promise(r=>setTimeout(r,80));if(window.__mode==='error')throw new ApiError('Fixture transaction rejected');if(window.__mode==='invalid')return {success:false};\nif(url.endsWith('/recover')){recovered=true;return {success:true,pet_id:'test-kith',destination:'storage'}}\nif(url.endsWith('/sell')){sold=true;return {success:true,egg_id:egg.id,dots:500}}\nadopted=true;return {success:true,pet_id:'adopted-kith',dots:270};}";
const entry=path.join(temporary,"entry.tsx");fs.writeFileSync(entry,"import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter} from 'react-router-dom';import Registry from '__WEB_ROOT__/src/pages/Cities/Kithna/KithnaRegistry.tsx';import {GameProvider,useGame} from '__WEB_ROOT__/src/app/providers/GameProvider.tsx';import '__WEB_ROOT__/src/global.css';import '__WEB_ROOT__/src/mobile.css';function Probe(){const {refreshKey}=useGame();window.__refresh=refreshKey;return <Registry/>;}createRoot(document.getElementById('root')).render(<BrowserRouter><GameProvider><Probe/></GameProvider></BrowserRouter>);".replaceAll("__WEB_ROOT__",webRoot.replaceAll(String.fromCharCode(92),"/")));
let server, browser, socket;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const pending = new Map(); let nextId = 0;
function cdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const value = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (value.exceptionDetails) throw Error(value.exceptionDetails.text + ': ' + JSON.stringify(value.exceptionDetails.exception));
  return value.result.value;
}
async function until(expression) {
  for (let i = 0; i < 100; i++) { if (await evaluate('Boolean('+expression+')')) return; await sleep(100); }
  throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText'));
}
async function clickText(text) {
  let point, hit;
  for (let attempt=0; attempt<20; attempt++) {
    await evaluate(`(() => { const el = [...document.querySelectorAll('button,a')].find(el => el.textContent.trim() === ${JSON.stringify(text)}); if (!el) throw Error('Missing control'); el.scrollIntoView({block:'center',behavior:'instant'}); })()`);
    await sleep(100);
    point = await evaluate(`(() => { const el = [...document.querySelectorAll('button,a')].find(el => el.textContent.trim() === ${JSON.stringify(text)}); const r=el.getBoundingClientRect(); return { x:r.left+r.width/2,y:r.top+r.height/2 }; })()`);
    hit = await evaluate(`(() => {const hit=document.elementFromPoint(${point.x},${point.y});return {tag:hit?.tagName,text:hit?.textContent,scrollY,viewport:innerHeight}})()`);
    if (hit.text?.trim() === text) break;
  }
  assert(hit.text?.trim() === text, 'Pointer target for '+text+': '+JSON.stringify({point,hit}));
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
}

(async () => {
  const { createServer } = await import(pathToFileURL(webRequire.resolve('vite')).href);
  server = await createServer({ root: webRoot, configFile: path.join(webRoot,'vite.config.ts'),
    cacheDir: path.join(temporary, 'vite-cache'),
    optimizeDeps: { entries: [entry], include: ['react', 'react-dom/client', 'react-router-dom'] },
    resolve: { dedupe: ['react', 'react-dom', 'react-router-dom'] },
    server: { port: 0, strictPort: false, host: '127.0.0.1', fs: { allow: [path.resolve('.'), temporary] } },
    plugins: [{ name: 'registry-offline-fixtures', enforce: 'pre',
      resolveId(id) { if (id === 'virtual:wildwood-fixture') return '\0wildwood-fixture'; },
      load(id) { if (id === '\0wildwood-fixture') return fixture; },
      transform(_code, id) {
        if (['/lib/api/baseClient.ts','/app/providers/useAuth.ts','/pages/storage/usePetStorage.ts'].some(suffix => id.replaceAll('\\','/').endsWith(suffix)))
          return 'export * from "virtual:wildwood-fixture";';
      },
      configureServer(vite) { vite.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/cities/')) return next();
        res.setHeader('Content-Type','text/html');
        res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><script type="module">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script></head><body><div id="root"></div><script type="module" src="/@fs/${entry.replaceAll('\\','/')}"></script></body></html>`);
      }); },
    }],
  });
  await server.listen(); const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const executable = process.env.WILDWOOD_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  assert(fs.existsSync(executable), 'Set WILDWOOD_TEST_BROWSER to an installed Chromium browser');
  const profile = path.join(temporary,'browser');
  browser = spawn(executable, ['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const portFile = path.join(profile,'DevToolsActivePort');
  for (let i=0; i<100 && !fs.existsSync(portFile); i++) await sleep(100);
  assert(fs.existsSync(portFile), 'Headless browser did not start');
  const port = fs.readFileSync(portFile,'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  const browserErrors = [];
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.id){ const callback=pending.get(message.id);pending.delete(message.id);message.error?callback.reject(Error(message.error.message)):callback.resolve(message.result); }
    if(message.method==='Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails);
    if(message.method==='Fetch.requestPaused') {
      const {requestId,request}=message.params;
      void cdp(request.url.startsWith(origin) ? 'Fetch.continueRequest' : 'Fetch.failRequest', request.url.startsWith(origin) ? {requestId} : {requestId,errorReason:'BlockedByClient'}).catch(error=>{if(!error.message.includes('Invalid InterceptionId'))throw error;});
    }
  });
  await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Fetch.enable',{patterns:[{urlPattern:'*'}]});

 await cdp('Page.navigate',{url:origin+'/cities/kithna/registry'});
 await until("document.querySelector('.registryEggBuyer .registryCard') && document.querySelector('.registryAdoptionCenter .registryCard') && document.querySelector('.lostKithRegistryActions button')");
 for(const [width,height] of [[320,800],[390,844],[760,900],[844,390],[1440,1000]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(150);
   const rects=await evaluate("[...document.querySelectorAll('.registryLayout > section')].map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}})");
   assert.equal(rects.length,3);assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Page overflow '+width);
   assert(await evaluate("document.querySelector('.dpPopupWindowContent').scrollWidth<=document.querySelector('.dpPopupWindowContent').clientWidth+1"),'Popup overflow '+width);
   if(width<=760)assert(rects[1].y>=rects[0].bottom-1 && rects[2].y>=rects[1].bottom-1,'Mobile stack');
   else assert(rects[1].x>=rects[0].right-1 && rects[2].y>=Math.max(rects[0].bottom,rects[1].bottom)-1,'Desktop columns');
   if(width===390||width===1440){const image=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temporary,'registry-'+width+'.png'),Buffer.from(image.data,'base64'));}
 }
 await evaluate("window.__listingCount=6;window.dispatchEvent(new Event('focus'))");
 await until("document.querySelectorAll('.registryAdoptionCenter .registryCard').length===5");
 await evaluate("window.__listingCount=1;window.dispatchEvent(new Event('focus'))");
 await until("document.querySelectorAll('.registryAdoptionCenter .registryCard').length===1");
 for(const mode of ['error','invalid','success']){
   await evaluate('window.__mode='+JSON.stringify(mode));
   const count=await evaluate("window.__calls.filter(c=>c.options).length");
   await evaluate("(()=>{const b=document.querySelector('.lostKithRegistryActions button');b.click();b.click()})()");
   await until("!document.querySelector('.lostKithRegistryActions button')?.disabled");await sleep(120);
   assert.equal(await evaluate("window.__calls.filter(c=>c.options).length"),count+1);
   assert.equal(await evaluate('window.__refresh'),mode==='success'?1:0);
   assert.equal(await evaluate("document.querySelectorAll('.lostKithRegistryEntry').length"),mode==='success'?0:1);
 }
 await until("document.querySelector('.registryWallet').textContent.includes('9,759')");
 for(const action of ['sale','adoption']){
   const section=action==='sale'?'.registryEggBuyer':'.registryAdoptionCenter';
   await clickText(action==='sale'?'Sell egg':'Adopt');
   await evaluate("window.__mode='error'");await clickText('Confirm '+action);
   await until("document.querySelector('"+section+" [role=alert]')");
   assert.equal(await evaluate("document.querySelectorAll('"+section+" .registryCard').length"),1,'Failure preserves visible item');
   await evaluate("window.__mode='success'");await clickText('Confirm '+action);
   await until("!document.querySelector('"+section+" .registryCard')");
 }
 assert.equal(await evaluate('window.__refresh'),3);
 const writes=await evaluate("window.__calls.filter(c=>c.options).map(c=>c.options.json)");
 assert(writes.every(body=>!('price' in body)&&!('quantity' in body)&&!('userId' in body)));
 assert.deepEqual(browserErrors,[]);
 console.log('PASS: Registry recovery/egg sale/adoption success and failure, confirmation, duplicate recovery guard, shared/wallet refresh, desktop and mobile layouts, no horizontal overflow. API mocked; DB suite tests persistence. Screenshots: '+temporary);
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  if(socket?.readyState===1){await cdp('Browser.close').catch(()=>{});socket.close();}
  browser?.kill();await server?.close();
});
