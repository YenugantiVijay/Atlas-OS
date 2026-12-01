import { APP_CONFIG } from './releases';

/** Public customer entry. URLs contain intent only, never credentials or grants. */
export function accountLink(plan?: string, product?: string) {
  const configured = APP_CONFIG.webAppUrl || (import.meta.env.DEV ? 'http://127.0.0.1:5173/' : '');
  try {
    const url = new URL(configured);
    const local = import.meta.env.DEV && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !local) || url.username || url.password) return undefined;
    url.pathname = '/account/'; url.search = ''; url.hash = '';
    if (plan) url.searchParams.set('plan', plan);
    if (product) url.searchParams.set('product', product);
    url.searchParams.set('billing', 'monthly');
    return url.href;
  } catch { return undefined; }
}
