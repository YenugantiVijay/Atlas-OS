import { describe, expect, it } from 'vitest';
import { accountIntent, workspaceLaunch } from './account-model';
const org = '12345678-1234-1234-1234-123456789abc';
describe('Customer intent and product launch boundaries', () => {
  it('forces a separate People quote even when an ERP plan is supplied', () => {
    expect(accountIntent('?product=company&plan=professional&billing=yearly')).toEqual({ product: 'company', plan: 'people-quote', billing: 'yearly' });
    expect(accountIntent('?product=electrical&plan=people-quote').plan).toBe('starter');
  });
  it('rejects unknown plans and products without interpreting access claims', () => {
    expect(accountIntent('?product=admin&plan=__proto__&billing=forever')).toEqual({ product: 'electrical', plan: 'starter', billing: 'monthly' });
  });
  it('launches People on its separate host, and never carries tokens or inherited query grants', () => {
    const link = workspaceLaunch('company', org, 'https://erp.example.test/?token=bad', 'https://people.example.test/?token=bad');
    expect(link).toBe(`https://people.example.test/?tool=company&org=${org}&portal=workspace#/people`);
    expect(workspaceLaunch('electrical', org, 'https://erp.example.test/', 'https://people.example.test/')).toBe(`https://erp.example.test/?tool=electrical&org=${org}&portal=workspace#/`);
  });
  it('rejects unsafe URLs, unknown tools and malformed workspace IDs', () => {
    expect(workspaceLaunch('company', org, '', 'javascript:alert(1)')).toBeNull();
    expect(workspaceLaunch('company', org, '', 'https://name:password@example.test/')).toBeNull();
    expect(workspaceLaunch('unknown', org, 'https://erp.example.test/', '')).toBeNull();
    expect(workspaceLaunch('electrical', '<script>', 'https://erp.example.test/', '')).toBeNull();
  });
  it('includes an assigned HR portal without granting a role through the link', () => {
    expect(workspaceLaunch('company', org, '', 'https://people.example.test/', 'hr')).toBe(`https://people.example.test/?tool=company&org=${org}&portal=hr#/people`);
    expect(workspaceLaunch('company', org, '', 'https://people.example.test/', 'superuser')).toBeNull();
  });

});
