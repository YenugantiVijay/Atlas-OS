import { INDUSTRY_TOOLS, isIndustryToolId } from '@/lib/industry-tools';

export const ACCOUNT_PLANS = { starter: 'Atlas Sprout', professional: 'Atlas Stride', 'enterprise-network': 'Atlas Summit — planned', 'people-quote': 'Atlas People — tailored quotation' } as const;
export type AccountPlan = keyof typeof ACCOUNT_PLANS;
export function accountIntent(search: string) {
  const query = new URLSearchParams(search);
  const requested = query.get('product');
  const product = requested && isIndustryToolId(requested) ? requested : 'electrical';
  const requestedPlan = query.get('plan');
  const plan: AccountPlan = product === 'company' ? 'people-quote'
    : requestedPlan && requestedPlan !== 'people-quote' && Object.prototype.hasOwnProperty.call(ACCOUNT_PLANS, requestedPlan) ? requestedPlan as AccountPlan : 'starter';
  return { product, plan, billing: query.get('billing') === 'yearly' ? 'yearly' : 'monthly' };
}
export function productName(product: string) {
  return isIndustryToolId(product) ? INDUSTRY_TOOLS[product].name : 'Unassigned product';
}
export function workspaceLaunch(product: string, org: string, configuredErp: string, configuredPeople: string, portal = 'workspace') {
  if (!['workspace','owner','manager','hr','team_lead','employee','admissions','school_admin','teacher','school_accounts','parent','student'].includes(portal) || !isIndustryToolId(product) || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(org)) return null;
  try {
    const url = new URL(product === 'company' ? configuredPeople : configuredErp);
    const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !local) || url.username || url.password) return null;
    url.pathname = '/'; url.search = ''; url.searchParams.set('tool', product); url.searchParams.set('org', org); url.searchParams.set('portal', portal);
    url.hash = ['hr','team_lead','manager','employee'].includes(portal) ? '/people' : product === 'company' ? '/people' : product === 'school' ? '/school' : '/';
    return url.href;
  } catch { return null; }
}
