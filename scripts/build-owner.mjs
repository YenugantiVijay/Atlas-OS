import {loadEnv} from 'vite';
import {spawnSync} from 'node:child_process';
// The private console remains local, but must manage the matching production backend.
const env=loadEnv('production',process.cwd(),'VITE_');
if(!env.VITE_SUPABASE_URL)throw new Error('Production Supabase configuration is required for the owner build.');
const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--mode','owner','--outDir','dist-owner'],{stdio:'inherit',windowsHide:true,env:{...process.env,...env}});
if(result.error)throw result.error;
process.exit(result.status??1);
