import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';
import {seal,sealProcess,verifyArchive,main,decodeShellWord} from './backup.mjs';
test('connection exports are parsed as data and never executed',()=>{
 assert.equal(decodeShellWord("'simple-value'"),'simple-value');
 assert.equal(decodeShellWord('"simple-value"'),'simple-value');
 for(const value of ['$(whoami)','word;bad','word|bad','"$TOKEN"'])assert.throws(()=>decodeShellWord(value));
});
test('encrypted backup survives decrypt/checksum verification and rejects corruption and wrong keys',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-backup-test-'));try{
  const raw=path.join(folder,'sample.sql');fs.writeFileSync(raw,'Synthetic audit fixture only\n'+('stock=100; invoice=118; payment=118;\n').repeat(1000));
  const key=randomBytes(32);const entry=await seal(raw,path.join(folder,'sample.enc'),key);
  await verifyArchive(folder,entry,key);await assert.rejects(()=>verifyArchive(folder,entry,randomBytes(32)));
  const damaged=fs.readFileSync(path.join(folder,'sample.enc'));damaged[4]^=1;fs.writeFileSync(path.join(folder,'sample.enc'),damaged);await assert.rejects(()=>verifyArchive(folder,entry,key));
  await assert.rejects(()=>verifyArchive(folder,{...entry,file:'../unsafe'},key));
  await assert.rejects(()=>main(['create','not-a-project',folder,path.join(folder,'key')]));
 }finally{fs.rmSync(folder,{recursive:true,force:true});}
});

test('production exporter encrypts process stdout without writing plaintext archive files',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-stream-backup-test-'));try{
  const key=randomBytes(32);const entry=await sealProcess(process.execPath,['-e',"process.stdout.write('synthetic binary archive'.repeat(10000))"],process.env,path.join(folder,'stream.enc'),key);
  await verifyArchive(folder,entry,key);assert.deepEqual(fs.readdirSync(folder),['stream.enc']);
  await assert.rejects(()=>sealProcess(process.execPath,['-e',"process.stderr.write('synthetic failure');process.exit(1)"],process.env,path.join(folder,'failed.enc'),key),/synthetic failure/);
 }finally{fs.rmSync(folder,{recursive:true,force:true});}
});
