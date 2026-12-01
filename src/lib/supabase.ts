import { validateSupabaseConfig } from './supabase-config';
export { validateSupabaseConfig, isSecretOrServiceRoleKey } from './supabase-config';
import { sessionAwareFetch } from './session-fetch';
import { sessionScope, productEntry, portalEntry } from './portal-entry';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfigStatus {
  configured: boolean;
  urlPreview?: string;
  keyType?: 'publishable' | 'anon';
  message: string;
  error?: string;
}

export interface SupabaseVerificationResult {
  configPresent: boolean;
  clientInitialized: boolean;
  networkRequestSuccessful: boolean;
  authEndpointReachable: boolean;
  databaseQuerySuccessful: boolean;
  databaseAuthorizationSuccessful: boolean;
  status: 'configured_and_reachable' | 'auth_error' | 'network_error' | 'unconfigured' | 'service_unavailable' | 'unknown';
  message: string;
  latencyMs?: number;
  projectUrl?: string;
  authSessionPresent: boolean;
  details?: string;
  databaseTablesVerified: false; // Explicit: Auth endpoint ping does not verify full schema or all RLS policies
}

/**
 * Returns whether Supabase is configured with valid environment variables.
 */
export const isSupabaseConfigured = (): boolean => {
  return validateSupabaseConfig().valid;
};

// Singleton client initialization
let clientInstance: SupabaseClient | null = null;

const initialConfig = validateSupabaseConfig();
if (initialConfig.valid && initialConfig.url && initialConfig.key) {
  clientInstance = createClient(initialConfig.url, initialConfig.key, {
    global: { fetch: sessionAwareFetch, headers: { 'x-atlas-product': productEntry() ?? '', 'x-atlas-portal': portalEntry() } },
    auth: {
      persistSession: true,
      ...(sessionScope() ? { storageKey: sessionScope() } : {}),
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

/**
 * Shared singleton Supabase client instance.
 * Null if environment variables are not configured or invalid.
 */
export const supabase: SupabaseClient | null = clientInstance;

/**
 * Retrieves the singleton Supabase client or throws a clear, actionable error if not configured.
 * This prevents silent degradation or fallbacks to fake Supabase clients.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!clientInstance) {
    const validation = validateSupabaseConfig();
    throw new Error(
      `Cannot obtain Supabase client: ${validation.error || 'Configuration missing'}. ` +
        'Please configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your local .env.local file.'
    );
  }
  return clientInstance;
}

/**
 * Returns formatted status summary of Supabase configuration.
 * Preserved for backwards compatibility with UI components.
 */
export const getSupabaseStatus = (): SupabaseConfigStatus => {
  const validation = validateSupabaseConfig();

  if (validation.valid) {
    return {
      configured: true,
      urlPreview: validation.url,
      keyType: validation.keyType,
      message: `Connected to Supabase project (${validation.keyType === 'publishable' ? 'Publishable Key' : 'Anon Key'}).`,
    };
  }

  return {
    configured: false,
    message:
      'Supabase environment variables not configured in .env.local. ATLAS OS is running with the deterministic in-memory & local-storage business engine with complete tenant isolation and audit trails.',
    error: validation.error,
  };
};

/**
 * Safe connection verification method.
 * Makes a minimal request to the Supabase Auth endpoint (supabase.auth.getSession()).
 * Reports success or useful error without exposing credentials.
 * Handles network errors gracefully.
 * Does not require a logged-in user and does not alter database state.
 *
 * NOTE: This verifies client initialization and Auth endpoint reachability.
 * It does NOT claim that database tables, schemas, or RLS policies have been verified.
 */
export async function verifySupabaseConnection(): Promise<SupabaseVerificationResult> {
  const validation = validateSupabaseConfig();

  if (!validation.valid || !validation.url) {
    return {
      configPresent: false,
      clientInitialized: false,
      networkRequestSuccessful: false,
      authEndpointReachable: false,
      databaseQuerySuccessful: false,
      databaseAuthorizationSuccessful: false,
      status: 'unconfigured',
      message: validation.error || 'Supabase is not configured in .env.local.',
      authSessionPresent: false,
      databaseTablesVerified: false,
    };
  }

  const client = clientInstance;
  if (!client) {
    return {
      configPresent: true,
      clientInitialized: false,
      networkRequestSuccessful: false,
      authEndpointReachable: false,
      databaseQuerySuccessful: false,
      databaseAuthorizationSuccessful: false,
      status: 'unconfigured',
      message: 'Supabase client instance is null despite passing configuration validation.',
      authSessionPresent: false,
      databaseTablesVerified: false,
    };
  }

  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let networkSuccessful = false;
  let authReachable = false;
  let dbQuerySuccessful = false;
  let dbAuthSuccessful = false;
  let sessionPresent = false;

  try {
    // 1. Session check from storage
    const { data: sessionData } = await client.auth.getSession();
    sessionPresent = Boolean(sessionData?.session);

    // 2. Real fresh network probe to remote server to prevent local-storage false positives
    if (typeof fetch === 'function') {
      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 1200) : null;
        const res = await fetch(`${validation.url}/auth/v1/health`, {
          method: 'GET',
          headers: { apikey: validation.key || '' },
          signal: controller?.signal,
        });
        if (timeoutId) clearTimeout(timeoutId);
        networkSuccessful = true;
        authReachable = res.ok || res.status < 500;
      } catch {
        networkSuccessful = false;
        authReachable = false;
      }
    }

    // 3. Database query probe with tight timeout
    try {
      const dbPromise = client
        .from('organizations')
        .select('id')
        .limit(1);

      const dbTimeout = new Promise<{ error: any }>((resolve) =>
        setTimeout(() => resolve({ error: new Error('Query timed out') }), 1200)
      );

      const { error: dbErr } = await Promise.race([dbPromise, dbTimeout]);

      if (!dbErr) {
        dbQuerySuccessful = true;
        dbAuthSuccessful = true;
      } else if (dbErr.code === 'PGRST301' || dbErr.message?.toLowerCase().includes('jwt')) {
        dbQuerySuccessful = true;
        dbAuthSuccessful = false; // Query reached PostgREST, but caller is unauthenticated
      }
    } catch {
      // Database network unreachable
    }

    const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.round(endTime - startTime);

    if (!networkSuccessful && !dbQuerySuccessful) {
      return {
        configPresent: true,
        clientInitialized: true,
        networkRequestSuccessful: false,
        authEndpointReachable: false,
        databaseQuerySuccessful: false,
        databaseAuthorizationSuccessful: false,
        status: 'network_error',
        message: 'Network probe failed: remote Supabase endpoint is unreachable from this client.',
        latencyMs,
        projectUrl: validation.url,
        authSessionPresent: sessionPresent,
        databaseTablesVerified: false,
      };
    }

    return {
      configPresent: true,
      clientInitialized: true,
      networkRequestSuccessful: true,
      authEndpointReachable: authReachable,
      databaseQuerySuccessful: dbQuerySuccessful,
      databaseAuthorizationSuccessful: dbAuthSuccessful,
      status: authReachable || dbQuerySuccessful ? 'configured_and_reachable' : 'service_unavailable',
      message:
        'Supabase client initialized, remote network probe succeeded, and services are reachable. (Database tables and RLS policies are not verified by this check).',
      latencyMs,
      projectUrl: validation.url,
      authSessionPresent: sessionPresent,
      databaseTablesVerified: false,
    };
  } catch (err: unknown) {
    const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.round(endTime - startTime);
    const errorMessage = err instanceof Error ? err.message : String(err);

    return {
      configPresent: true,
      clientInitialized: true,
      networkRequestSuccessful: false,
      authEndpointReachable: false,
      databaseQuerySuccessful: false,
      databaseAuthorizationSuccessful: false,
      status: 'network_error',
      message: `Network error while reaching Supabase Auth endpoint: ${errorMessage}`,
      latencyMs,
      projectUrl: validation.url,
      authSessionPresent: sessionPresent,
      databaseTablesVerified: false,
    };
  }
}
