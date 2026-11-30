import { defineConfig, mergeConfig } from 'vite';
import base from '../../vite.config';

// Two localhost test servers must not write the same Vite optimizer cache.
export default defineConfig(async (env) => {
  const config = typeof base === 'function' ? await base(env) : await base;
  return mergeConfig(config, { cacheDir: 'node_modules/.vite-payroll-tests' });
});
