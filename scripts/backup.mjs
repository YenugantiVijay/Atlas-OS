/** Explicit-project, encrypted logical backup. Never exports into the repository. */
import {execFileSync,spawn} from 'node:child_process';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';

export async function seal(source,destination,key){
 const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);
 await pipeline(fs.createReadStream(source),cipher,fs.createWriteStream(destination,{flags:'wx',mode:0o600}));
 return {file:path.basename(destination),iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),sha256:await digest(source),encryptedSha256:await digest(destination),bytes:fs.statSync(source).size};
}
async function digest(file){const hash=createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex');}
export async function verifyArchive(folder,entry,key){
 if(path.basename(entry.file)!==entry.file)throw new Error('Invalid archive path.');
 const file=path.join(folder,entry.file);if(await digest(file)!==entry.encryptedSha256)throw new Error('Encrypted archive checksum mismatch.');
 const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(entry.iv,'hex'));decipher.setAuthTag(Buffer.from(entry.tag,'hex'));
 const hash=createHash('sha256');let bytes=0;
 await pipeline(fs.createReadStream(file),decipher,async function*(source){for await(const chunk of source){hash.update(chunk);bytes+=chunk.length;} });
 if(hash.digest('hex')!==entry.sha256||bytes!==entry.bytes)throw new Error('Decrypted archive checksum mismatch.');
}
/** Encrypt a process output stream; plaintext archive bytes are never written to disk. */
export async function sealProcess(command,args,env,destination,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),hash=createHash('sha256');let bytes=0,stderr='',timedOut=false;
 const child=spawn(command,args,{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
 child.stderr.on('data',chunk=>{if(stderr.length<16000)stderr+=chunk.toString();});
 const timeout=Number(env.ATLAS_BACKUP_TIMEOUT_MS||600000);
 if(!Number.isInteger(timeout)||timeout<1000||timeout>3600000){child.kill();throw new Error('Backup timeout must be between 1000 and 3600000 milliseconds.');}
 const timer=setTimeout(()=>{timedOut=true;child.kill();},timeout);
 const exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code===0?resolve():reject(new Error(stderr.replaceAll(env.PGPASSWORD||'__NO_PASSWORD__','[redacted]').slice(0,1600)||(timedOut?'Archive export exceeded the deadline; no verified backup was created.':'Archive process failed.'))));});
 try{
  await Promise.all([exit,pipeline(child.stdout,async function*(source){for await(const chunk of source){hash.update(chunk);bytes+=chunk.length;yield chunk;}},cipher,fs.createWriteStream(destination,{flags:'wx',mode:0o600}))]);
  return {file:path.basename(destination),iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),sha256:hash.digest('hex'),encryptedSha256:await digest(destination),bytes};
 }finally{clearTimeout(timer);if(child.exitCode===null)child.kill();}
}
/** Decode a generated shell assignment as data, with no evaluation or environment expansion. */
export function decodeShellWord(word){
 let result='',quote='';
 for(let i=0;i<word.length;i++){
  const char=word[i];
  if(quote==="'"){if(char==="'")quote='';else result+=char;continue;}
  if(char==='\\'){if(++i>=word.length)throw new Error('Invalid connection quoting.');result+=word[i];continue;}
  if(quote==='"'){if(char==='"')quote='';else{if(char==='$'||char==='`')throw new Error('Connection expansion is not allowed.');result+=char;}continue;}
  if(char==="'"||char==='"'){quote=char;continue;}
  if(/[\s$`;|&<>]/.test(char))throw new Error('Connection expansion is not allowed.');result+=char;
 }
 if(quote)throw new Error('Unclosed connection quoting.');return result;
}
export async function main(args){
 const [action,...rest]=args;
 if(action==='verify'){
  const [manifestPath,keyFile]=rest;if(!manifestPath||!keyFile)throw new Error('Usage: backup.mjs verify <manifest.json> <key-file>');
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));const key=fs.readFileSync(keyFile);if(key.length!==32)throw new Error('A 32-byte backup key is required.');
  for(const entry of manifest.files)await verifyArchive(path.dirname(manifestPath),entry,key);
  console.log('PASS: all '+manifest.files.length+' encrypted archives decrypt and match their source checksums. This is not a database restore drill.');return;
 }
 if(action!=='create')throw new Error('Usage: backup.mjs create <project-ref> <absolute-output-directory> <absolute-key-file>');
 const [project,output,keyFile]=rest;
 if(!/^[a-z]{20}$/.test(project??'')||!path.isAbsolute(output??'')||!path.isAbsolute(keyFile??''))throw new Error('Explicit project ref and absolute output/key paths are required.');
 const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const resolved=path.resolve(output);const relative=path.relative(repo,resolved);
 if(!relative.startsWith('..')&&!path.isAbsolute(relative))throw new Error('Backup files must be outside the repository.');
 const keyRelative=path.relative(resolved,path.resolve(keyFile));
 if(!keyRelative.startsWith('..')&&!path.isAbsolute(keyRelative))throw new Error('Store the encryption key outside the backup directory.');
 if(fs.existsSync(output))throw new Error('Choose a new output directory; existing backups are never overwritten.');
 const cli=process.env.SUPABASE_CLI||'supabase';
 fs.mkdirSync(output,{recursive:true,mode:0o700});
 let key;if(fs.existsSync(keyFile))key=fs.readFileSync(keyFile);else{fs.mkdirSync(path.dirname(keyFile),{recursive:true,mode:0o700});key=randomBytes(32);fs.writeFileSync(keyFile,key,{flag:'wx',mode:0o600});}
 if(key.length!==32)throw new Error('A 32-byte backup key is required.');
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-backup-'));const files=[];
 try{
  // The CLI obtains a short-lived database login for the explicit project. Never execute its shell script.
  let generated;try{generated=execFileSync(cli,['db','dump','--remote='+project,'--dry-run'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true,timeout:60000});}catch{throw new Error('Could not obtain an export connection for the explicit project.');}
  const pgEnv={...process.env,PGSSLMODE:'require',PGCONNECT_TIMEOUT:'15',PGAPPNAME:'atlas-backup-audit',PGOPTIONS:'-c statement_timeout=30000 -c lock_timeout=10000'};
  for(const name of ['PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE']){
   const line=generated.split('\n').find(line=>line.startsWith('export '+name+'='));
   if(!line)throw new Error('CLI export connection is missing '+name+'.');
   pgEnv[name]=decodeShellWord(line.slice(('export '+name+'=').length));
  }
  if(process.env.ATLAS_BACKUP_POOLER_URL_FILE){
   const pooler=new URL(fs.readFileSync(process.env.ATLAS_BACKUP_POOLER_URL_FILE,'utf8').trim());
   if(pooler.protocol!=='postgresql:'||!pooler.hostname.endsWith('.pooler.supabase.com')||pooler.port!=='5432'||pooler.username!=='postgres.'+project)throw new Error('A matching project session-pooler URL is required.');
   pgEnv.PGHOST=pooler.hostname;pgEnv.PGHOSTADDR='';pgEnv.PGPORT='5432';
   if(!pgEnv.PGUSER.endsWith('.'+project))pgEnv.PGUSER+='.'+project;
  }
  const pgDump=process.env.PG_DUMP||'pg_dump';
  files.push(await sealProcess(pgDump,['--no-password','--format=custom','--role=postgres',...['public','atlas_private','atlas_school','auth','storage','extensions','supabase_migrations'].map(schema=>'--schema='+schema)],pgEnv,path.join(output,'database.dump.enc'),key));
  const manifest={version:1,project,createdAt:new Date().toISOString(),cipher:'aes-256-gcm',scope:'Application and identity custom-format archive: public, atlas_private, atlas_school, auth, storage, extensions and supabase_migrations in one consistent snapshot',limitations:['Storage object bytes, service configuration, external secrets, global role definitions and role passwords are not included. Restore into a compatible Supabase environment with required roles/extensions provisioned.','Keep the encryption key in a separate secured location.','Run a disposable database restore drill; checksum verification alone does not prove recoverability.'],files};
  fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  for(const entry of files)await verifyArchive(output,entry,key);
  console.log('PASS: encrypted export created and verified for project '+project+'. Manifest: '+path.join(output,'manifest.json'));
 }finally{fs.rmSync(temporary,{recursive:true,force:true});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
