import {loadEnv} from 'vite';
import {spawnSync} from 'node:child_process';
// The locked company build must use production configuration, never .env.local staging values.
const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--mode','tool-company','--outDir','dist-people'],{stdio:'inherit',env:{...process.env,...loadEnv('production',process.cwd(),'VITE_')}});
if(result.error)throw result.error;process.exit(result.status??1);
