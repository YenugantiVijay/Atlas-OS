import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
test('retirement worker never caches or intercepts business requests',()=>{
 assert.doesNotMatch(source,/addEventListener\(['"]fetch|caches\.open|respondWith|addAll/);
 assert.doesNotMatch(readFileSync(new URL('../index.html',import.meta.url),'utf8'),/rel="manifest"/);
});
test('retirement deletes only Atlas public caches and unregisters itself',async()=>{
 const events={},removed=[];let claimed=false,unregistered=false,waiting=false;
 vm.runInNewContext(source,{self:{addEventListener:(name,fn)=>events[name]=fn,skipWaiting:async()=>{waiting=true;},clients:{claim:async()=>{claimed=true;}},registration:{unregister:async()=>{unregistered=true;}}},caches:{keys:async()=>['atlas-public-pwa-old','unrelated-cache'],delete:async key=>removed.push(key)}});
 let task;events.install({waitUntil:p=>task=p});await task;assert.equal(waiting,true);
 events.activate({waitUntil:p=>task=p});await task;
 assert.deepEqual(removed,['atlas-public-pwa-old']);assert.equal(claimed,true);assert.equal(unregistered,true);
});
