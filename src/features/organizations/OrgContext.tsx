import { newPasswordError } from '@/features/auth/access-policy';
import { useWorkspaceSession } from '@/features/auth/useWorkspaceSession';
import { sessionScope, productEntry, portalEntry, filterProductWorkspaces } from '@/lib/portal-entry';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { clearAllReceivingTabData } from '@/features/receiving/receiving-workspace';
import type { Session } from '@supabase/supabase-js';
import {
  Organization,
  Role,
  Membership,
  User,
  BusinessCategory,
  EligibilityStatus,
  SubscriptionStatus,
  OrganizationEligibility,
  OrganizationSubscription,
} from '@/types';
import { storage } from '@/lib/storage';
import { BUSINESS_CATEGORIES } from '@/lib/business-categories';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { queryClient } from '@/app/query-client';
import { requestSignInCode } from '@/features/auth/email-sign-in';
import { AuthenticatorChallenge } from '@/features/auth/AuthenticatorChallenge';
import { Button } from '@/components/ui/Button';

export type CreateOrganizationInput = Omit<Organization, 'id' | 'createdAt' | 'updatedAt'> & {
  businessCategory?: BusinessCategory;
  sellsElectricalProducts?: boolean;
  productLines?: string[];
  idempotencyKey?: string;
  panExceptionReason?: string;
  panExceptionReference?: string;
};

export interface OrgContextType {
  currentOrg: Organization | null;
  organizations: Organization[];
  currentRole: Role | null;
  currentUser: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  isMockAuth: boolean;
  isDemoMode: boolean;
  isLoadingAuth: boolean;
  isLoadingOrgData: boolean;
  isSwitchingOrg: boolean;
  authError: string | null;
  eligibility: OrganizationEligibility | null;
  subscription: OrganizationSubscription | null;
  canWriteOperations: boolean;
  declareEligibility: (params: {
    businessCategory: BusinessCategory;
    sellsElectricalProducts: boolean;
    productLines: string[];
  }) => Promise<OrganizationEligibility>;
  switchOrganization: (orgId: string) => Promise<void>;
  createOrganization: (data: CreateOrganizationInput) => Promise<Organization>;
  updateOrganization: (orgId: string, updates: Partial<Organization>) => Promise<Organization>;
  updateCurrentUser: (updates: Partial<User>) => Promise<User>;
  refreshOrgData: (preferredOrgId?: string) => Promise<void>;
  memberships: Membership[];
  signIn: (email: string, password: string) => Promise<{ error?: string; needsVerification?: boolean }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error?: string; sessionPresent: boolean }>;
  sendEmailCode: (email: string, purpose: 'signin' | 'signup') => Promise<{ error?: string }>;
  verifyEmailCode: (email: string, code: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
}

const OrgContext = createContext<OrgContextType | undefined>(undefined);

const ACTIVE_ORG_STORAGE_KEY = sessionScope() ? sessionScope() + ':organization' : 'atlas_active_org_id_v2';
const AUTH_MODE_STORAGE_KEY = sessionScope() ? sessionScope() + ':mode' : 'atlas_auth_mode_v2';

export interface CreateOrganizationRpcParams {
  p_name: string;
  p_legal_name: string | null;
  p_gstin: string | null;
  p_pan: string | null;
  p_currency: string;
  p_phone: string | null;
  p_email: string | null;
  p_address_line1: string | null;
  p_city: string | null;
  p_state: string | null;
  p_pincode: string | null;
  p_business_category: BusinessCategory | null;
  p_sells_electrical_products: boolean;
  p_product_lines: string[];
  p_idempotency_key: string | null;
  p_pan_exception_reason?: string | null;
  p_pan_exception_reference?: string | null;
}

export interface CreateOrganizationRpcResponse {
  id: string;
  name: string;
  legal_name?: string | null;
  gstin?: string | null;
  pan?: string | null;
  phone?: string | null;
  email?: string | null;
  address_line1?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  currency?: string | null;
  eligibility_status?: EligibilityStatus | null;
  business_category?: BusinessCategory | null;
  sells_electrical_products?: boolean | null;
  product_lines?: string[] | null;
  rejection_reason?: string | null;
  reviewer_notes?: string | null;
  trial_initialized?: boolean | null;
  created_at: string;
  updated_at: string;
  idempotent_replay?: boolean;
}

export interface DbOrganizationRow {
  id: string;
  name: string;
  legal_name?: string | null;
  gstin?: string | null;
  pan?: string | null;
  phone?: string | null;
  email?: string | null;
  address_line1?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  currency?: string | null;
  logo_url?: string | null;
  receipt_template?: string | null;
  receipt_message?: string | null;
  created_at: string;
  updated_at: string;
}

export function isCreateOrgRpcResponse(data: unknown): data is CreateOrganizationRpcResponse {
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.name === 'string' &&
    candidate.name.length > 0 &&
    typeof candidate.created_at === 'string' &&
    typeof candidate.updated_at === 'string'
  );
}

// Helper to map snake_case Postgres row or RPC JSONB to Organization interface
export function mapDbOrg(row: DbOrganizationRow | CreateOrganizationRpcResponse): Organization {
  return {
    id: row.id,
    name: row.name,
    legalName: row.legal_name || undefined,
    gstin: row.gstin || undefined,
    pan: row.pan || undefined,
    phone: ('phone' in row && row.phone) ? row.phone : undefined,
    email: ('email' in row && row.email) ? row.email : undefined,
    addressLine1: ('address_line1' in row && row.address_line1) ? row.address_line1 : undefined,
    city: ('city' in row && row.city) ? row.city : undefined,
    state: ('state' in row && row.state) ? row.state : undefined,
    pincode: ('pincode' in row && row.pincode) ? row.pincode : undefined,
    currency: row.currency || 'INR',
    logoUrl: ('logo_url' in row && row.logo_url) ? row.logo_url : undefined,
    receiptTemplate: 'receipt_template' in row && row.receipt_template === 'compact' ? 'compact' : 'classic',
    receiptMessage: 'receipt_message' in row ? row.receipt_message ?? '' : '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface DbMembershipRow {
  id: string;
  organization_id: string;
  user_id: string;
  role: string;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

// Helper to map snake_case Postgres row to Membership interface
export function mapDbMembership(row: DbMembershipRow): Membership {
  return {
    id: row.id,
    organizationId: row.organization_id,
    userId: row.user_id,
    role: row.role as Role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export interface DbEligibilityRow {
  organization_id: string;
  business_category: string;
  sells_electrical_products: boolean;
  product_lines: string[];
  status: string;
  rejection_reason?: string | null;
  reviewer_notes?: string | null;
  declared_at: string;
  declared_by: string;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export function mapDbEligibility(row: DbEligibilityRow): OrganizationEligibility {
  return {
    organizationId: row.organization_id,
    businessCategory: row.business_category as BusinessCategory,
    sellsElectricalProducts: row.sells_electrical_products,
    productLines: row.product_lines || [],
    status: row.status as EligibilityStatus,
    rejectionReason: row.rejection_reason,
    reviewerNotes: row.reviewer_notes,
    declaredAt: row.declared_at,
    declaredBy: row.declared_by,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface DbSubscriptionRow {
  organization_id: string;
  status: string;
  plan_tier: string;
  trial_started_at: string;
  trial_ends_at: string;
  current_period_starts_at?: string | null;
  current_period_ends_at?: string | null;
  grace_period_ends_at?: string | null;
  payment_method_entered: boolean;
  created_at?: string;
  updated_at?: string;
}

export function mapDbSubscription(row: DbSubscriptionRow): OrganizationSubscription {
  return {
    organizationId: row.organization_id,
    status: row.status as SubscriptionStatus,
    planTier: row.plan_tier,
    trialStartedAt: row.trial_started_at,
    trialEndsAt: row.trial_ends_at,
    currentPeriodStartsAt: row.current_period_starts_at,
    currentPeriodEndsAt: row.current_period_ends_at,
    gracePeriodEndsAt: row.grace_period_ends_at,
    paymentMethodEntered: row.payment_method_entered,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function evaluateOperationalWriteAccess(
  role: Role | null,
  eligibility: OrganizationEligibility | null,
  subscription: OrganizationSubscription | null,
  isDemoMode: boolean
): boolean {
  if (isDemoMode) return true;
  if (!role) return false;
  if (!eligibility || eligibility.status !== 'approved') return false;
  if (!subscription) return false;

  const now = Date.now();
  if (subscription.status === 'trialing') {
    if (!subscription.trialEndsAt) return false;
    const endsAt = new Date(subscription.trialEndsAt).getTime();
    return now <= endsAt;
  }

  if (subscription.status === 'active') {
    const endTimestamp = subscription.gracePeriodEndsAt || subscription.currentPeriodEndsAt;
    if (!endTimestamp) return false;
    if (endTimestamp === 'infinity') return true;
    const endsAt = new Date(endTimestamp).getTime();
    return now <= endsAt;
  }

  return false;
}

// Keep the workspace mounted across normal token refreshes. Supabase verifies
// the token before this key can be marked verified.
function assuranceKey(session: Session): string {
  try {
    const payload = session.access_token.split('.')[1];
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof claims.session_id === 'string') return JSON.stringify([session.user.id, claims.session_id, claims.aal]);
  } catch {
    // Fall back to an exact token match when claims are unavailable.
  }
  return session.access_token;
}

export const OrgProvider: React.FC<{ children: React.ReactNode; requireAuthenticator?: boolean }> = ({ children, requireAuthenticator = false }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [assurance, setAssurance] = useState<{ key: string; status: 'verified' | 'challenge' | 'error' } | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [currentOrg, setCurrentOrg] = useState<Organization | null>(null);
  const [currentRole, setCurrentRole] = useState<Role | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingOrgData, setIsLoadingOrgData] = useState(false);
  const [isSwitchingOrg, setIsSwitchingOrg] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<OrganizationEligibility | null>(null);
  const [subscription, setSubscription] = useState<OrganizationSubscription | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    return localStorage.getItem(AUTH_MODE_STORAGE_KEY) === 'demo';
  });

  // Concurrency and race condition guards
  const loadGenerationRef = useRef(0);
  const switchGenerationRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);
  // Auth may emit SIGNED_IN repeatedly when a browser tab regains focus.
  // Track the last fully loaded identity to avoid full-screen reloads.
  const loadedUserIdRef = useRef<string | null>(null);
  const verifiedAssuranceRef = useRef<string | null>(null);
  const inFlightLoadPromiseRef = useRef<{ token: string; promise: Promise<void> } | null>(null);

  const isMockAuth = isDemoMode;
  const isAuthenticated = Boolean(session && !isDemoMode);

  // Derive operational write permission matching Migration 014 SQL
  const canWriteOperations = evaluateOperationalWriteAccess(
    currentRole,
    eligibility,
    subscription,
    isDemoMode
  );

  // Load organizations, active membership, eligibility, and subscription from remote Supabase
  const loadRemoteData = useCallback(async (activeSession: Session, preferredOrgId?: string): Promise<void> => {
    if (!supabase) return;

    const authUser = activeSession.user;
    if (!authUser) return;

    // Concurrency Guard: Deduplicate in-flight loads for the same authenticated user
    if (!preferredOrgId && inFlightLoadPromiseRef.current && inFlightLoadPromiseRef.current.token === activeSession.access_token) {
      return inFlightLoadPromiseRef.current.promise;
    }

    // Increment request generation counter to invalidate stale overlapping requests
    const currentGen = ++loadGenerationRef.current;

    // Immediate account purge on user switch to prevent temporary cross-account data bleed
    if (activeUserIdRef.current && activeUserIdRef.current !== authUser.id) {
      loadedUserIdRef.current = null;
      setOrganizations([]);
      setCurrentOrg(null);
      setCurrentRole(null);
      setMemberships([]);
      setEligibility(null);
      setSubscription(null);
    }
    activeUserIdRef.current = authUser.id;

    setIsLoadingOrgData(true);
    setAuthError(null);

    const loadPromise = (async () => {
      try {
        const key = requireAuthenticator ? assuranceKey(activeSession) : null;
        if (key && verifiedAssuranceRef.current !== key) {
          try {
            const { data, error } = await supabase!.auth.mfa.getAuthenticatorAssuranceLevel(activeSession.access_token);
            if (error) throw error;
            if (loadGenerationRef.current !== currentGen) return;
            const verified = data.currentLevel === 'aal2';
            verifiedAssuranceRef.current = verified ? key : null;
            setAssurance({ key, status: verified ? 'verified' : 'challenge' });
            if (!verified) return;
          } catch {
            if (loadGenerationRef.current === currentGen) {
              setAssurance({ key, status: 'error' });
            }
            return;
          }
        }
        // 1. Set current user profile
        const userProfile: User = {
          id: authUser.id,
          email: authUser.email || '',
          fullName:
            authUser.user_metadata?.full_name ||
            authUser.user_metadata?.name ||
            authUser.email?.split('@')[0] ||
            'User',
          avatarUrl: authUser.user_metadata?.avatar_url || '',
        };
        setCurrentUser(userProfile);

        // 2. Query organizations authorized via RLS
        const { data: dbOrgs, error: orgsErr } = await supabase
          .from('organizations')
          .select('*');

        if (orgsErr) {
          throw new Error('Failed to load organizations: ' + orgsErr.message);
        }

        let orgList: Organization[] = (dbOrgs || []).map(mapDbOrg);
        const requestedProduct = productEntry();
        if (requestedProduct) {
          const access = await supabase.rpc('atlas_product_workspaces', { p_product: requestedProduct, p_portal: portalEntry() });
          if (access.error || !Array.isArray(access.data)) throw new Error('Product access could not be verified. Confirm the portal migration is installed and retry.');
          orgList = filterProductWorkspaces(orgList,access.data);
        }

        // 3. Query memberships for current user
        const { data: dbMems, error: memsErr } = await supabase
          .from('memberships')
          .select('*')
          .eq('user_id', authUser.id)
          .eq('is_active', true);

        if (memsErr) {
          throw new Error('Failed to load memberships: ' + memsErr.message);
        }

        const memList: Membership[] = (dbMems || []).map(mapDbMembership);

        // 4. Derive active organization
        const savedOrgId = localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
        const requestedOrgId = new URLSearchParams(window.location.search).get('org');
        if (requestedOrgId && !orgList.some(o => o.id === requestedOrgId)) {
          throw new Error('The requested workspace is not assigned to this account and product. Return to My Atlas to choose a workspace.');
        }
        const active = orgList.find((o) => o.id === (requestedOrgId || preferredOrgId))
          || orgList.find((o) => o.id === savedOrgId) || orgList[0] || null;

        // 5. Hydrate business eligibility & subscription for active org
        let fetchedEligibility: OrganizationEligibility | null = null;
        let fetchedSubscription: OrganizationSubscription | null = null;

        if (active) {
          const [eligibilityRes, subscriptionRes] = await Promise.all([
            supabase
              .from('organization_eligibility')
              .select('*')
              .eq('organization_id', active.id)
              .maybeSingle(),
            supabase
              .from('organization_subscriptions')
              .select('*')
              .eq('organization_id', active.id)
              .maybeSingle(),
          ]);

          if (eligibilityRes.error) {
            throw new Error(`Failed to load organization eligibility: ${eligibilityRes.error.message}`);
          }
          if (subscriptionRes.error) {
            throw new Error(`Failed to load organization subscription: ${subscriptionRes.error.message}`);
          }

          if (eligibilityRes.data) {
            fetchedEligibility = mapDbEligibility(eligibilityRes.data as DbEligibilityRow);
          }
          if (subscriptionRes.data) {
            fetchedSubscription = mapDbSubscription(subscriptionRes.data as DbSubscriptionRow);
          }

          if (fetchedEligibility && fetchedEligibility.organizationId !== active.id) {
            throw new Error('Integrity violation: fetched eligibility does not match active organization.');
          }
          if (fetchedSubscription && fetchedSubscription.organizationId !== active.id) {
            throw new Error('Integrity violation: fetched subscription does not match active organization.');
          }
        }

        // Stale Response Check: Check whether this generation is still the latest active generation
        if (loadGenerationRef.current !== currentGen) {
          return;
        }

        loadedUserIdRef.current = authUser.id;
        setOrganizations(orgList);
        setMemberships(memList);
        setCurrentOrg(active);

        if (active) {
          localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, active.id);
          const matchMem = memList.find((m) => m.organizationId === active.id);
          setCurrentRole(matchMem ? matchMem.role : null);
          setEligibility(fetchedEligibility);
          setSubscription(fetchedSubscription);
        } else {
          localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
          setCurrentRole(null);
          setEligibility(null);
          setSubscription(null);
        }
      } catch (err: unknown) {
        if (loadGenerationRef.current === currentGen) {
          const msg = err instanceof Error ? err.message : String(err);
          loadedUserIdRef.current = null;
          setAuthError(msg);
          setCurrentRole(null);
          setEligibility(null);
          setSubscription(null);
        }
      } finally {
        if (loadGenerationRef.current === currentGen) {
          setIsLoadingOrgData(false);
        }
      }
    })();

    inFlightLoadPromiseRef.current = { token: activeSession.access_token, promise: loadPromise };

    try {
      await loadPromise;
    } finally {
      if (inFlightLoadPromiseRef.current?.promise === loadPromise) {
        inFlightLoadPromiseRef.current = null;
      }
    }
  }, [requireAuthenticator]);

  // Load offline demo data from storage.ts
  const loadDemoData = useCallback(() => {
    storage.initialize();
    const orgs = storage.getOrganizations();
    setOrganizations(orgs);

    const user = storage.getCurrentUser();
    setCurrentUser(user);

    const activeId = storage.getCurrentOrgId();
    const found = orgs.find((o) => o.id === activeId) || orgs[0] || null;
    setCurrentOrg(found);

    if (found) {
      const mems = storage.getMemberships(found.id);
      setMemberships(mems);

      const activeMem = mems.find(
        (m) => m.userId === user.id && m.isActive
      );
      setCurrentRole(activeMem ? activeMem.role : null);

      setEligibility(null);
      setSubscription(null);
    } else {
      setMemberships([]);
      setCurrentRole(null);
      setEligibility(null);
      setSubscription(null);
    }
    setIsLoadingOrgData(false);
  }, []);

  // Initialize session and listen for auth state transitions
  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      setIsLoadingAuth(true);
      const isExplicitDemo = localStorage.getItem(AUTH_MODE_STORAGE_KEY) === 'demo';

      if (supabase && isSupabaseConfigured()) {
        try {
          const { data: { session: initialSession }, error } = await supabase.auth.getSession();
          if (error) {
            console.warn('Supabase getSession notice:', error.message);
          }

          if (isMounted) {
            if (initialSession) {
              setSession(initialSession);
              setIsDemoMode(false);
              localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
              await loadRemoteData(initialSession);
            } else if (isExplicitDemo) {
              setSession(null);
              setIsDemoMode(true);
              loadDemoData();
            } else {
              // Live Cloud Mode is the explicit production default!
              // Unauthenticated users will see the Cloud Gate with clear choices.
              setSession(null);
              setIsDemoMode(false);
              setCurrentOrg(null);
              setCurrentRole(null);
              setOrganizations([]);
              setMemberships([]);
              setCurrentUser(null);
              setEligibility(null);
              setSubscription(null);
            }
          }
        } catch (err: unknown) {
          if (isMounted) {
            setAuthError(err instanceof Error ? err.message : String(err));
            if (isExplicitDemo) {
              setIsDemoMode(true);
              loadDemoData();
            } else {
              setSession(null);
              setIsDemoMode(false);
              setEligibility(null);
              setSubscription(null);
            }
          }
        }
      } else {
        // Supabase client unconfigured in this environment
        if (isMounted) {
          if (isExplicitDemo) {
            setIsDemoMode(true);
            loadDemoData();
          } else {
            setIsDemoMode(false);
            setSession(null);
            setEligibility(null);
            setSubscription(null);
          }
        }
      }

      if (isMounted) {
        setIsLoadingAuth(false);
      }
    }

    initAuth();

    // Listen to real Supabase Auth events
    let authSub: { unsubscribe: () => void } | null = null;
    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
        if (!isMounted) return;

        if (event === 'MFA_CHALLENGE_VERIFIED') {
          // Read the persisted session after Supabase releases its auth lock.
          window.setTimeout(() => {
            if (!isMounted) return;
            void supabase!.auth.getSession().then(({ data }) => {
              if (!isMounted || !data.session || data.session.access_token !== newSession?.access_token) return;
              setSession(data.session);
              void loadRemoteData(data.session);
            });
          }, 0);
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          setSession(newSession);
          setIsDemoMode(false);
          localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
          if (newSession && (loadedUserIdRef.current !== newSession.user.id ||
            (requireAuthenticator && verifiedAssuranceRef.current !== assuranceKey(newSession)))) {
            if (loadedUserIdRef.current !== newSession.user.id) queryClient.clear();
            void loadRemoteData(newSession);
          }
        } else if (event === 'SIGNED_OUT') {
          clearAllReceivingTabData(); // no supplier prices or unsaved receipt data retained after logout
          activeUserIdRef.current = null;
          loadedUserIdRef.current = null;
          verifiedAssuranceRef.current = null;
          setAssurance(null);
          loadGenerationRef.current++;
          switchGenerationRef.current++;
          inFlightLoadPromiseRef.current = null;
          setSession(null);
          setCurrentOrg(null);
          setCurrentRole(null);
          setOrganizations([]);
          setMemberships([]);
          setCurrentUser(null);
          setEligibility(null);
          setSubscription(null);
          setIsSwitchingOrg(false);
          setIsLoadingOrgData(false);
          setAuthError(null);
          localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
          localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
          // Purge all cached queries immediately upon logout
          queryClient.clear();
          // Never silently force demo mode; user lands on the Cloud Gate
          setIsDemoMode(false);
        }
      });
      authSub = data.subscription;
    }

    return () => {
      isMounted = false;
      if (authSub) {
        authSub.unsubscribe();
      }
    };
  }, [loadRemoteData, loadDemoData, requireAuthenticator]);

  // Organization Switching: Flushes query cache and derives new server-enforced role with race-condition protection
  const switchOrganization = async (orgId: string) => {
    // Purge cached query data immediately to prevent cross-tenant data bleed
    queryClient.clear();

    if (isMockAuth) {
      // Demo mode switching
      storage.setCurrentOrgId(orgId);
      loadDemoData();
      return;
    }

    if (!supabase) {
      throw new Error('Cloud backend is not configured: Supabase client is uninitialized.');
    }

    const targetOrg = organizations.find((o) => o.id === orgId);
    if (!targetOrg) {
      throw new Error('Access Denied: You do not belong to the requested organization.');
    }

    // Monotonically increasing switch request generation counter
    const currentGen = ++switchGenerationRef.current;
    // Invalidate any overlapping loadRemoteData executions
    loadGenerationRef.current++;

    // Track organization-switch loading state
    setIsSwitchingOrg(true);
    setIsLoadingOrgData(true);
    setAuthError(null);

    // CRITICAL: Clear previously selected organization's eligibility and subscription IMMEDIATELY
    setEligibility(null);
    setSubscription(null);

    setCurrentOrg(targetOrg);
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, targetOrg.id);

    // Re-derive server-verified role for this specific organization
    const matchMem = memberships.find((m) => m.organizationId === targetOrg.id);
    setCurrentRole(matchMem ? matchMem.role : null);

    // Hydrate eligibility and subscription for target organization
    try {
      const [eligibilityRes, subscriptionRes] = await Promise.all([
        supabase
          .from('organization_eligibility')
          .select('*')
          .eq('organization_id', targetOrg.id)
          .maybeSingle(),
        supabase
          .from('organization_subscriptions')
          .select('*')
          .eq('organization_id', targetOrg.id)
          .maybeSingle(),
      ]);

      // Stale Response Check: Discard this response if a newer switch or logout occurred
      if (switchGenerationRef.current !== currentGen) {
        return;
      }

      // Check both query results for database/network errors
      if (eligibilityRes.error) {
        throw new Error(`Failed to load eligibility for ${targetOrg.name}: ${eligibilityRes.error.message}`);
      }
      if (subscriptionRes.error) {
        throw new Error(`Failed to load subscription for ${targetOrg.name}: ${subscriptionRes.error.message}`);
      }

      const fetchedEligibility = eligibilityRes.data
        ? mapDbEligibility(eligibilityRes.data as DbEligibilityRow)
        : null;
      const fetchedSubscription = subscriptionRes.data
        ? mapDbSubscription(subscriptionRes.data as DbSubscriptionRow)
        : null;

      // Consistency Verification: Confirm that the final organization, role, eligibility and subscription
      // all belong to the same selected organization
      if (fetchedEligibility && fetchedEligibility.organizationId !== targetOrg.id) {
        throw new Error('Data integrity violation: fetched eligibility does not match selected organization.');
      }
      if (fetchedSubscription && fetchedSubscription.organizationId !== targetOrg.id) {
        throw new Error('Data integrity violation: fetched subscription does not match selected organization.');
      }

      setEligibility(fetchedEligibility);
      setSubscription(fetchedSubscription);
      setAuthError(null);
    } catch (err: unknown) {
      if (switchGenerationRef.current === currentGen) {
        const msg = err instanceof Error ? err.message : String(err);
        setAuthError(msg);
        // Retain selected organization for lawful read-only access, but never grant write access on failed verification
        setEligibility(null);
        setSubscription(null);
      }
    } finally {
      if (switchGenerationRef.current === currentGen) {
        setIsSwitchingOrg(false);
        setIsLoadingOrgData(false);
      }
    }
  };

  const signIn: OrgContextType['signIn'] = async (email, password) => {
    if (!supabase) {
      return { error: 'Supabase is not configured in this environment.' };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { error: error.status === 429 ? 'Too many sign-in attempts. Wait before trying again.' : 'Sign-in could not be completed. Check your details or verify your email.', needsVerification: error.code === 'email_not_confirmed' };
      }

      if (data.session) {
        setSession(data.session);
        setIsDemoMode(false);
        localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
        queryClient.clear();
        await loadRemoteData(data.session);
      }

      return data.session ? {} : { error: 'Cloud sign-in did not return a session. Try again.' };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string
  ): Promise<{ error?: string; sessionPresent: boolean }> => {
    if (!supabase) {
      return { error: 'Supabase is not configured in this environment.', sessionPresent: false };
    }

    const policyError = newPasswordError(password);
    if (policyError) return { error: policyError, sessionPresent: false };
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
          },
        },
      });

      if (error) return { error: error.message, sessionPresent: false };

      if (data.session) {
        setSession(data.session);
        setIsDemoMode(false);
        localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
        queryClient.clear();
        await loadRemoteData(data.session);
        return { sessionPresent: true };
      }

      return { sessionPresent: false };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : String(err), sessionPresent: false };
    }
  };

  const sendEmailCode: OrgContextType['sendEmailCode'] = async (email, purpose) => {
    if (!supabase) return { error: 'Cloud sign-in is unavailable in this environment.' };
    if (purpose === 'signin') return requestSignInCode(supabase, email);
    const { error } = await supabase.auth.resend({ email, type: 'signup' });
    if (!error) return {};
    if (error.status === 429) return { error: 'Too many requests. Wait before requesting another code.' };
    if (error.code === 'otp_disabled' || error.code === 'signup_disabled' || error.code === 'user_not_found' || error.code === 'user_already_exists' || error.code === 'email_not_confirmed') {
      return {};
    }
    return { error: 'The email code could not be requested. Try again in a moment.' };
  };

  const verifyEmailCode: OrgContextType['verifyEmailCode'] = async (email, code) => {
    if (!supabase) return { error: 'Cloud sign-in is unavailable in this environment.' };
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error?.status === 429) return { error: 'Too many attempts. Wait before trying again.' };
    if (error || !data.session) return { error: 'The code is incorrect or expired. Check the code or request a new one.' };

    setSession(data.session);
    setIsDemoMode(false);
    localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
    queryClient.clear();
    await loadRemoteData(data.session);
    return {};
  };

  const signOut = async () => {
    if (session?.user.id) {
      try { sessionStorage.removeItem(`atlas-session-policy:${sessionScope() || 'workspace'}:${session.user.id}`); } catch { /* Browser storage may be unavailable. */ }
    }
    activeUserIdRef.current = null;
    verifiedAssuranceRef.current = null;
    setAssurance(null);
    loadGenerationRef.current++;
    switchGenerationRef.current++;
    inFlightLoadPromiseRef.current = null;
    setSession(null);
    setCurrentOrg(null);
    setCurrentRole(null);
    setOrganizations([]);
    setMemberships([]);
    setCurrentUser(null);
    setEligibility(null);
    setSubscription(null);
    setIsSwitchingOrg(false);
    setIsLoadingOrgData(false);
    setAuthError(null);
    localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
    queryClient.clear();
    setIsDemoMode(false);

    if (supabase && session) {
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch (err) {
        console.warn('SignOut notice:', err);
      }
    }
  };

  useWorkspaceSession(isDemoMode ? null : session, signOut);

  const enterDemoMode = () => {
    setIsDemoMode(true);
    localStorage.setItem(AUTH_MODE_STORAGE_KEY, 'demo');
    queryClient.clear();
    loadDemoData();
  };

  const exitDemoMode = () => {
    setIsDemoMode(false);
    localStorage.removeItem(AUTH_MODE_STORAGE_KEY);
    queryClient.clear();
    if (session) {
      loadRemoteData(session);
    } else {
      setCurrentOrg(null);
      setCurrentRole(null);
      setOrganizations([]);
      setMemberships([]);
      setCurrentUser(null);
      setEligibility(null);
      setSubscription(null);
      setIsLoadingOrgData(false);
    }
  };

  const createOrganization = async (
    data: CreateOrganizationInput
  ): Promise<Organization> => {
    if (isMockAuth) {
      const newOrg = storage.createOrganization(data);
      loadDemoData();
      return newOrg;
    }

    if (!supabase) {
      throw new Error('Cloud backend is not configured: Supabase client is uninitialized.');
    }

    // Reuse provided attempt-scoped idempotency key or generate fallback
    const idempotencyKey =
      data.idempotencyKey ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : null);

    const businessCategory = data.businessCategory || 'electrical_retail';
    const sellsElectricalProducts = data.sellsElectricalProducts ?? true;
    const productLines = data.productLines || [];

    // Send all 15 supported entity, eligibility, and control parameters to atomic create_organization RPC (Migration 019)
    const rpcPayload: CreateOrganizationRpcParams = {
      p_name: data.name.trim(),
      p_legal_name: data.legalName?.trim() || null,
      p_gstin: data.gstin?.trim().toUpperCase() || null,
      p_pan: data.pan?.trim().toUpperCase() || null,
      p_currency: data.currency ? data.currency.trim().toUpperCase() : 'INR',
      p_phone: data.phone?.trim() || null,
      p_email: data.email?.trim() || null,
      p_address_line1: data.addressLine1?.trim() || null,
      p_city: data.city?.trim() || null,
      p_state: data.state?.trim() || null,
      p_pincode: data.pincode?.trim() || null,
      p_business_category: businessCategory,
      p_sells_electrical_products: sellsElectricalProducts,
      p_product_lines: productLines,
      p_idempotency_key: idempotencyKey,
      p_pan_exception_reason: data.panExceptionReason?.trim() || null,
      p_pan_exception_reference: data.panExceptionReference?.trim() || null,
    };

    const v2Res = await supabase.rpc(
      'create_organization_v2',
      rpcPayload
    );
    let rawRpcData = v2Res.data;
    let rpcErr = v2Res.error;

    // Graceful backward-compatibility fallback to legacy 15-parameter create_organization
    // if target cloud database has not yet applied migration 030
    if (rpcErr && (rpcErr.message?.includes('create_organization_v2') || rpcErr.code === 'PGRST202')) {
      const {
        p_pan_exception_reason: _unusedReason,
        p_pan_exception_reference: _unusedRef,
        ...legacyPayload
      } = rpcPayload;
      const legacyRes = await supabase.rpc('create_organization', legacyPayload);
      rawRpcData = legacyRes.data;
      rpcErr = legacyRes.error;
    }

    if (rpcErr) {
      throw new Error('Failed to create organization remotely: ' + rpcErr.message);
    }

    // Validate that the returned JSONB object conforms to expected structure
    if (!isCreateOrgRpcResponse(rawRpcData)) {
      throw new Error('Failed to create organization: Server returned an invalid or malformed response.');
    }

    const createdOrg = mapDbOrg(rawRpcData);

    // Authenticated ownership and membership verification
    let verifiedMembership: Membership | null = null;
    const authUserId = session?.user?.id;

    if (authUserId) {
      const { data: memberRows, error: memberErr } = await supabase
        .from('memberships')
        .select('*')
        .eq('organization_id', createdOrg.id)
        .eq('user_id', authUserId)
        .eq('is_active', true);

      if (memberErr) {
        throw new Error(
          `Organization created (${createdOrg.id}) but failed to verify server membership: ${memberErr.message}`
        );
      }

      if (!memberRows || memberRows.length === 0) {
        throw new Error(
          `Organization created (${createdOrg.id}) but server membership could not be confirmed. Access denied.`
        );
      }

      verifiedMembership = mapDbMembership(memberRows[0] as DbMembershipRow);
    } else {
      throw new Error(
        `Organization created (${createdOrg.id}) but caller has no active session to verify membership.`
      );
    }

    // Hydrate eligibility and subscription from database
    const [eligibilityRes, subscriptionRes] = await Promise.all([
      supabase
        .from('organization_eligibility')
        .select('*')
        .eq('organization_id', createdOrg.id)
        .maybeSingle(),
      supabase
        .from('organization_subscriptions')
        .select('*')
        .eq('organization_id', createdOrg.id)
        .maybeSingle(),
    ]);

    if (eligibilityRes.error) {
      throw new Error(`Organization created (${createdOrg.id}) but failed to hydrate eligibility: ${eligibilityRes.error.message}`);
    }
    if (subscriptionRes.error) {
      throw new Error(`Organization created (${createdOrg.id}) but failed to hydrate subscription: ${subscriptionRes.error.message}`);
    }

    const verifiedEligibility = eligibilityRes.data
      ? mapDbEligibility(eligibilityRes.data as DbEligibilityRow)
      : null;
    const verifiedSubscription = subscriptionRes.data
      ? mapDbSubscription(subscriptionRes.data as DbSubscriptionRow)
      : null;

    if (verifiedEligibility && verifiedEligibility.organizationId !== createdOrg.id) {
      throw new Error('Data integrity violation: verified eligibility does not match created organization.');
    }
    if (verifiedSubscription && verifiedSubscription.organizationId !== createdOrg.id) {
      throw new Error('Data integrity violation: verified subscription does not match created organization.');
    }

    // Update active organization and verified role only after confirmation
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, createdOrg.id);
    setCurrentOrg(createdOrg);
    setCurrentRole(verifiedMembership.role);
    setEligibility(verifiedEligibility);
    setSubscription(verifiedSubscription);
    // Purge cached query data immediately to prevent cross-tenant data bleed
    queryClient.clear();

    setOrganizations((prev) => {
      const exists = prev.some((o) => o.id === createdOrg.id);
      return exists
        ? prev.map((o) => (o.id === createdOrg.id ? createdOrg : o))
        : [...prev, createdOrg];
    });

    setMemberships((prev) => {
      const exists = prev.some((m) => m.id === verifiedMembership!.id);
      return exists
        ? prev.map((m) => (m.id === verifiedMembership!.id ? verifiedMembership! : m))
        : [...prev, verifiedMembership!];
    });

    return createdOrg;
  };

  const updateOrganization = async (
    orgId: string,
    updates: Partial<Organization>
  ): Promise<Organization> => {
    if (isMockAuth) {
      const updated = storage.updateOrganization(orgId, updates);
      loadDemoData();
      return updated;
    }

    if (!supabase) {
      throw new Error('Cloud backend is not configured: Supabase client is uninitialized.');
    }

    const dbPayload: any = {};
    if (updates.name !== undefined) dbPayload.name = updates.name;
    if (updates.legalName !== undefined) dbPayload.legal_name = updates.legalName;
    if (updates.gstin !== undefined) dbPayload.gstin = updates.gstin;
    if (updates.pan !== undefined) dbPayload.pan = updates.pan;
    if (updates.phone !== undefined) dbPayload.phone = updates.phone;
    if (updates.email !== undefined) dbPayload.email = updates.email;
    if (updates.addressLine1 !== undefined) dbPayload.address_line1 = updates.addressLine1;
    if (updates.city !== undefined) dbPayload.city = updates.city;
    if (updates.state !== undefined) dbPayload.state = updates.state;
    if (updates.pincode !== undefined) dbPayload.pincode = updates.pincode;
    if (updates.currency !== undefined) dbPayload.currency = updates.currency;
    if (updates.logoUrl !== undefined) dbPayload.logo_url = updates.logoUrl || null;
    if (updates.receiptTemplate !== undefined) dbPayload.receipt_template = updates.receiptTemplate;
    if (updates.receiptMessage !== undefined) dbPayload.receipt_message = updates.receiptMessage;

    const { data: updatedRows, error } = await supabase
      .from('organizations')
      .update(dbPayload)
      .eq('id', orgId)
      .select();

    if (error) {
      throw new Error('Failed to update organization: ' + error.message);
    }

    if (!updatedRows || updatedRows.length === 0) {
      throw new Error('Organization update rejected by database authorization.');
    }

    if (session) {
      await loadRemoteData(session);
    }

    return mapDbOrg(updatedRows[0]);
  };

  const updateCurrentUser = async (updates: Partial<User>): Promise<User> => {
    if (isMockAuth) {
      const updated = storage.updateCurrentUser(updates);
      setCurrentUser(updated);
      loadDemoData();
      return updated;
    }

    if (!supabase) {
      throw new Error('Cloud backend is not configured: Supabase client is uninitialized.');
    }

    // In Supabase Auth, update user metadata
    const { data: updatedAuth, error } = await supabase.auth.updateUser({
      data: {
        full_name: updates.fullName,
        avatar_url: updates.avatarUrl,
      },
    });

    if (error) {
      throw new Error('Failed to update profile: ' + error.message);
    }

    const updatedUser: User = {
      id: updatedAuth.user.id,
      email: updatedAuth.user.email || '',
      fullName: updates.fullName || currentUser?.fullName || '',
      avatarUrl: updates.avatarUrl ?? currentUser?.avatarUrl,
    };

    setCurrentUser(updatedUser);
    return updatedUser;
  };

  const declareEligibility = async (params: {
    businessCategory: BusinessCategory;
    sellsElectricalProducts: boolean;
    productLines: string[];
  }): Promise<OrganizationEligibility> => {
    if (!currentOrg) {
      throw new Error('No active organization selected.');
    }

    if (isMockAuth || isDemoMode) {
      // Demo Mode deterministic simulation
      let newStatus: EligibilityStatus = 'approved';
      let rejectionReason: string | undefined;
      let reviewerNotes: string | undefined;

      if (params.businessCategory === 'other_unsupported') {
        newStatus = 'rejected';
        rejectionReason =
          'Choose a supported business category or contact Atlas OS about a specialized workflow.';
      } else if (BUSINESS_CATEGORIES[params.businessCategory].electrical && !params.sellsElectricalProducts) {
        newStatus = 'rejected';
        rejectionReason =
          'Choose a category that reflects the products your business sells.';
      } else if (!params.productLines || params.productLines.length === 0) {
        newStatus = 'review_required';
        reviewerNotes = 'Self-declaration lacked declared product lines. Flagged for manual review.';
      } else if (eligibility?.status === 'rejected') {
        newStatus = 'review_required';
        reviewerNotes = 'Resubmission following previous rejection. Queued for platform reviewer evaluation.';
      } else if (eligibility?.status === 'review_required') {
        newStatus = 'review_required';
        reviewerNotes = 'Declaration updated while pending manual review.';
      }

      const updatedEligibility: OrganizationEligibility = {
        organizationId: currentOrg.id,
        businessCategory: params.businessCategory,
        sellsElectricalProducts: params.sellsElectricalProducts,
        productLines: params.productLines || [],
        status: newStatus,
        rejectionReason,
        reviewerNotes,
        declaredAt: new Date().toISOString(),
        declaredBy: currentUser?.id || 'demo-user',
        updatedAt: new Date().toISOString(),
      };

      setEligibility(updatedEligibility);

      // If approved and no subscription exists, initialize a 7-day trial idempotently
      if (newStatus === 'approved') {
        if (!subscription) {
          const now = Date.now();
          const newSub: OrganizationSubscription = {
            organizationId: currentOrg.id,
            status: 'trialing',
            planTier: 'trial',
            trialStartedAt: new Date(now).toISOString(),
            trialEndsAt: new Date(now + 7 * 24 * 3600 * 1000).toISOString(),
            paymentMethodEntered: false,
          };
          setSubscription(newSub);
        }
      }

      queryClient.clear();
      return updatedEligibility;
    }

    if (!supabase) {
      throw new Error('Cloud backend is not configured: Supabase client is uninitialized.');
    }

    // Role check: Only owners can submit self-declaration
    if (currentRole !== 'owner') {
      throw new Error('ERR_FORBIDDEN: Only organization owners can submit eligibility declarations.');
    }

    const { error: rpcErr } = await supabase.rpc(
      'self_declare_organization_eligibility',
      {
        p_org_id: currentOrg.id,
        p_category: params.businessCategory,
        p_sells_electrical: params.sellsElectricalProducts,
        p_product_lines: params.productLines,
      }
    );

    if (rpcErr) {
      throw new Error('Failed to submit eligibility declaration: ' + rpcErr.message);
    }

    // Hydrate updated eligibility and subscription from PostgreSQL
    const [eligibilityRes, subscriptionRes] = await Promise.all([
      supabase
        .from('organization_eligibility')
        .select('*')
        .eq('organization_id', currentOrg.id)
        .maybeSingle(),
      supabase
        .from('organization_subscriptions')
        .select('*')
        .eq('organization_id', currentOrg.id)
        .maybeSingle(),
    ]);

    if (eligibilityRes.error) {
      throw new Error(`Failed to load updated eligibility: ${eligibilityRes.error.message}`);
    }
    if (subscriptionRes.error) {
      throw new Error(`Failed to load updated subscription: ${subscriptionRes.error.message}`);
    }

    const updatedEligibility = eligibilityRes.data
      ? mapDbEligibility(eligibilityRes.data as DbEligibilityRow)
      : null;
    const updatedSubscription = subscriptionRes.data
      ? mapDbSubscription(subscriptionRes.data as DbSubscriptionRow)
      : null;

    setEligibility(updatedEligibility);
    setSubscription(updatedSubscription);
    queryClient.clear();

    if (!updatedEligibility) {
      throw new Error('Failed to retrieve updated eligibility record from server.');
    }

    return updatedEligibility;
  };

  const refreshOrgData = async (preferredOrgId?: string) => {
    if (!isMockAuth && session) {
      await loadRemoteData(session, preferredOrgId);
    } else {
      loadDemoData();
    }
  };

  const assuranceStatus = session && assurance && assurance.key === assuranceKey(session) ? assurance.status : null;
  const needsAuthenticator = requireAuthenticator && isAuthenticated && assuranceStatus !== 'verified';

  return (
    <OrgContext.Provider
      value={{
        currentOrg,
        organizations,
        currentRole,
        currentUser,
        session,
        isAuthenticated,
        isMockAuth,
        isDemoMode,
        isLoadingAuth,
        isLoadingOrgData,
        isSwitchingOrg,
        authError,
        eligibility,
        subscription,
        canWriteOperations,
        declareEligibility,
        switchOrganization,
        createOrganization,
        updateOrganization,
        updateCurrentUser,
        refreshOrgData,
        memberships,
        signIn,
        signUp,
        sendEmailCode,
        verifyEmailCode,
        signOut,
        enterDemoMode,
        exitDemoMode,
      }}
    >
      {needsAuthenticator && supabase && session ? (
        <main className="grid min-h-dvh place-items-center bg-surface-panel p-4">
          <section aria-labelledby="industry-auth-title" className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-surface-card p-6 shadow-sm">
            <img src="/favicon.svg" width={44} height={44} alt="Atlas OS" />
            <h1 id="industry-auth-title" className="text-xl font-bold text-content-primary">Verify your authenticator</h1>
            {assuranceStatus === 'challenge' ? (
              <AuthenticatorChallenge key={session.user.id} client={supabase} name="Atlas OS"
                onSignOut={() => void signOut()} />
            ) : assuranceStatus === 'error' ? (
              <>
                <p role="alert" className="text-sm text-rose-700">Atlas OS couldn’t verify your sign-in. Try again.</p>
                <Button onClick={() => { setAssurance(null); void loadRemoteData(session); }}>Try again</Button>
                <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
              </>
            ) : <p role="status">Checking sign-in…</p>}
          </section>
        </main>
      ) : children}
    </OrgContext.Provider>
  );
};

export const useOrg = (): OrgContextType => {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error('useOrg must be used within an OrgProvider');
  return ctx;
};
