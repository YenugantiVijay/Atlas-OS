import { showsIndustryNavigation } from '@/hooks/useIndustryTool';
import { INDUSTRY_TOOLS } from '@/lib/industry-tools';
import { afterEach,describe,expect,it } from 'vitest';
import { filterProductWorkspaces,invalidPortalEntry,portalEntry,portalHref,portalPathAllowed,productEntry,sessionScope } from './portal-entry';
afterEach(()=>window.history.replaceState({},'','/'));
describe('Product and portal entry boundaries',()=>{
 it('isolates the four new trading products from each other and from existing products',()=>{
  const ids=['stationery','computer-hardware','furniture','fmcg','electronics','grocery','flowers','nursery'];
  const scopes=ids.map(id=>{window.history.replaceState({},'','/?tool='+id+'&portal=owner');expect(productEntry()).toBe(id);expect(invalidPortalEntry()).toBe(false);return sessionScope();});expect(new Set(scopes).size).toBe(ids.length);
 });
 it('uses distinct sessions for products and roles',()=>{
  const scopes=['?tool=electrical&portal=owner','?tool=school&portal=school_admin','?tool=school&portal=parent','?tool=electrical&portal=employee'].map(search=>{window.history.replaceState({},'','/'+search);return sessionScope();});expect(new Set(scopes).size).toBe(4);
 });
 it('rejects unsupported entry values without falling back to an existing cloud session',()=>{
  window.history.replaceState({},'','/?tool=not-a-product');expect(invalidPortalEntry()).toBe(true);expect(sessionScope()).toBe('atlas-invalid-entry-v1');
  window.history.replaceState({},'','/?tool=school&portal=superuser');expect(invalidPortalEntry()).toBe(true);
 });
 it('creates clean full-page role entry URLs and keeps attendance in its own portal',()=>{
  window.history.replaceState({},'','/?tool=electrical&unrelated=private#/invoices');const url=new URL(portalHref('school','parent'));expect(url.search).toBe('?tool=school&portal=parent');expect(url.hash).toBe('#/school');
  expect(new URL(portalHref('electrical','employee')).hash).toBe('#/people');
 });
 it('does not offer business pages within attendance or family portals',()=>{
  for(const portal of ['employee','manager','parent','student','teacher','school_accounts'] as const)expect(portalPathAllowed(portal,'/invoices')).toBe(false);
  expect(portalPathAllowed('employee','/attendance/my')).toBe(true);expect(portalPathAllowed('employee','/attendance')).toBe(false);expect(portalPathAllowed('manager','/attendance')).toBe(true);
 });
 it('filters a previously saved company out when another product is requested',()=>{
  const orgs=[{id:'vijay-electronics',name:'Vijay Electronics'},{id:'school-a',name:'School A'}];
  expect(filterProductWorkspaces(orgs,[{organization_id:'school-a'}])).toEqual([orgs[1]]);
  expect(filterProductWorkspaces(orgs,[])).toEqual([]);
  expect(()=>filterProductWorkspaces(orgs,{allowed:true})).toThrow();
  expect(()=>filterProductWorkspaces(orgs,[null])).toThrow();
 });
 it('reads only known product and portal identifiers',()=>{
  expect(productEntry('?tool=school')).toBe('school');expect(portalEntry('?portal=teacher')).toBe('teacher');expect(productEntry('?tool=unknown')).toBeUndefined();
 });
});

it('offers people, payroll and banking navigation in every supported industry',()=>{
 for(const id of Object.keys(INDUSTRY_TOOLS) as (keyof typeof INDUSTRY_TOOLS)[]) {
  for(const path of ['/people','/payroll','/bank-accounts'])expect(showsIndustryNavigation(id,path)).toBe(true);
 }
 for(const portal of ['employee','hr','team_lead'] as const) {
  expect(portalPathAllowed(portal,'/people')).toBe(true);
  expect(portalPathAllowed(portal,'/payroll')).toBe(false);
  expect(portalPathAllowed(portal,'/bank-accounts')).toBe(false);
 }
});

it('isolates company sign-in sessions and excludes ERP pages from the company product',()=>{
 const scopes=['company','school','electrical'].map(id=>{window.history.replaceState({},'','/?tool='+id+'&portal=owner');return sessionScope();});
 expect(new Set(scopes).size).toBe(3);
 expect(productEntry('?tool=company')).toBe('company');
 for(const route of ['/products','/invoices','/school','/orders','/ai'])expect(showsIndustryNavigation('company',route)).toBe(false);
 for(const role of ['owner','hr','team_lead','employee'] as const)expect(new URL(portalHref('company',role)).search).toBe('?tool=company&portal='+role);
});
