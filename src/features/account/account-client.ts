import { createClient } from '@supabase/supabase-js';
import { validateSupabaseConfig } from '@/lib/supabase-config';
import { sessionAwareFetch } from '@/lib/session-fetch';

const config = validateSupabaseConfig();
// A customer identity is independent of the last ERP organization and portal.
export const accountClient = config.valid && config.url && config.key ? createClient(config.url, config.key, {
  global: { fetch: sessionAwareFetch },
  auth: { storageKey: 'atlas-account-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
}) : null;

export interface AccountWorkspace {
  id: string; name: string; product: string; role: string;
  portals: string[]; status: string | null; plan_tier: string | null; trial_ends_at: string | null; current_period_ends_at: string | null;
}
export interface Enquiry {
  id: string; product: string; plan: string; billing: string; kind: string; note: string;
  status: string; created_at: string;
}
export interface AccountOverview {
  profile: { display_name: string; company_name: string; activity_consent: boolean };
  reports: { id: string; subject: string; status: string; client_update: string | null; created_at: string }[];
  workspaces: AccountWorkspace[]; enquiries: Enquiry[];
}
export async function accountRequest<T>(action: string, data: object = {}): Promise<T> {
  if (!accountClient) throw new Error('Account service is not configured.');
  const result = await accountClient.rpc('atlas_account_request', { p_action: action, p_data: data });
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}
