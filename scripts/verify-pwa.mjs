import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const root = path.resolve('dist');
const screenshots = path.resolve('test-results/pwa');
await mkdir(screenshots, { recursive: true });
let legacy = true;
const types = {'.html':'text/html','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.css':'text/css'};
const server = createServer(async (req,res) => {
  const url = new URL(req.url,'http://localhost');
  if(url.pathname==='/api/probe') {res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}); res.end('{"private":true}'); return;}
  const requested = path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(requested!==root && !requested.startsWith(root+path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    const file = (await stat(requested)).isDirectory() ? path.join(requested,'index.html') : requested;
    let body = await readFile(file);
    if(file.endsWith('sw.js') && legacy) body=Buffer.from("self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil((async()=>{await caches.open('atlas-public-pwa-legacy');await self.clients.claim();})()));");
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
  } catch {res.writeHead(404);res.end('Not found');}
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = 'http://127.0.0.1:'+server.address().port;
let browser;
try {
 browser=await chromium.launch({headless:true});const context=await browser.newContext({serviceWorkers:'allow'});const page=await context.newPage();
 await page.goto(origin+'/');
 assert.equal(await page.locator('link[rel="manifest"]').count(),0);
 assert.equal(await page.getByRole('link',{name:'Install Atlas OS',exact:true}).count(),0);
 await page.goto(origin+'/install.html');
 await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;});
 await page.waitForFunction(async()=>!!navigator.serviceWorker.controller && (await caches.keys()).includes('atlas-public-pwa-legacy'));
 legacy=false;
 await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
 await page.waitForFunction(async()=>!(await navigator.serviceWorker.getRegistration()));
 await page.waitForFunction(async()=>!(await caches.keys()).some(key=>key.startsWith('atlas-public-pwa-')));
 await page.goto(origin+'/install.html');await page.getByRole('heading',{name:'Atlas OS is online-only'}).waitFor();
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await context.setOffline(true);let denied=false;try{await page.goto(origin+'/');}catch{denied=true;}assert.equal(denied,true);
 await context.close();console.log('PASS: online-only delivery, retired worker/cache removal, no installation manifest, mobile layout and no offline business fallback.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
