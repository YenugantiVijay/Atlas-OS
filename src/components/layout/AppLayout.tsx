import { PortalGate, PortalDirectory } from '@/features/portals/PortalWorkspace';
import { portalEntry, PORTALS, PORTAL_DESCRIPTIONS } from '@/lib/portal-entry';
import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, Navigate } from 'react-router-dom';
import { Sparkles, Lock, Loader2, AlertCircle, RotateCcw, LogOut } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { CommandPalette } from './CommandPalette';
import { NewOrgModal } from './NewOrgModal';
import { useOrg } from '@/features/organizations/OrgContext';
import { Button } from '@/components/ui/Button';
import { AuthModal } from '@/features/auth/AuthModal';
import { useToast } from '@/components/ui/Toast';
import { Action } from '@/lib/permissions';
import { useActionPermission } from '@/hooks/useActionPermission';
import { BusinessVerificationModal } from '@/features/organizations/BusinessVerificationModal';
import { toolQuickOrder, useIndustryTool } from '@/hooks/useIndustryTool';
import { industryTheme } from '@/lib/industry-theme';
import { OfflineSyncIndicator } from '@/components/ui/OfflineSyncIndicator';

export const RouteLoadingFallback: React.FC = () => (
  <div className="flex flex-col items-center justify-center min-h-[380px] gap-3.5 text-atlas-600 animate-in fade-in duration-200">
    <div className="w-11 h-11 rounded-2xl bg-atlas-100 flex items-center justify-center border border-atlas-200 shadow-xs">
      <Loader2 className="w-5 h-5 animate-spin text-atlas-600" />
    </div>
    <span className="text-xs font-semibold tracking-wide text-content-secondary">
      Loading view...
    </span>
  </div>
);

export const AppLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isNewOrgModalOpen, setIsNewOrgModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
  const navigate = useNavigate();
  const tool = useIndustryTool();
  const { showToast } = useToast();
  const { check: checkActionPermission } = useActionPermission();

  const {
    isDemoMode,
    isAuthenticated,
    isLoadingAuth,
    isLoadingOrgData,
    isSwitchingOrg,
    authError,
    eligibility,
    subscription,
    canWriteOperations,
    currentOrg,
    currentUser,
    currentRole,
    organizations,
    enterDemoMode,
    exitDemoMode,
    refreshOrgData,
    signOut,
  } = useOrg();

  // Feature pages hold local state outside React Query. Remount them when the
  // tenant/account changes so drafts, details and delayed responses cannot carry over.
  const workspaceKey = `${isDemoMode ? 'demo' : 'cloud'}:${currentUser?.id}:${currentOrg?.id}:${currentRole}`;

  // Global keyboard shortcut: Ctrl+K / Cmd+K to toggle Command Palette
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const handleOpenQuickCreate = (type?: string) => {
    if (tool?.id === 'company') { navigate('/people'); return; }
    if (tool?.id === 'school') { navigate('/school'); return; }
    const actionType = type || 'order';
    const actionMap: Record<string, Action> = {
      product: 'products:create',
      customer: 'customers:manage',
      quotation: 'quotations:create',
      order: 'orders:create',
      payment: 'payments:record',
    };
    const reqAction = actionMap[actionType] || 'orders:create';

    const perm = checkActionPermission(reqAction);
    if (!perm.allowed) {
      showToast(
        perm.reason === 'role_unauthorized' ? 'error' : 'warning',
        perm.title || 'Action Restricted',
        perm.message || 'Operational write access is disabled. Please verify your business eligibility and subscription status.'
      );
      return;
    }

    switch (actionType) {
      case 'product':
        navigate('/products?action=create');
        break;
      case 'customer':
        navigate('/customers?action=create');
        break;
      case 'quotation':
        navigate('/quotations?action=create');
        break;
      case 'order':
        navigate(toolQuickOrder(tool).path);
        break;
      case 'payment':
        navigate('/payments?action=record');
        break;
      default:
        navigate(toolQuickOrder(tool).path);
    }
  };

  // State 1 & 2: Loading gate — full-screen fallback while authentication or initial organization state resolve
  if (isLoadingAuth || (isLoadingOrgData && !currentOrg)) {
    return (
      <div className="min-h-screen bg-surface-canvas flex items-center justify-center">
        <div className="flex flex-col items-center gap-3.5 text-atlas-600 animate-in fade-in duration-200">
          <div className="w-12 h-12 rounded-2xl bg-atlas-100 flex items-center justify-center border border-atlas-200 shadow-xs">
            <Loader2 className="w-6 h-6 animate-spin text-atlas-600" />
          </div>
          <span className="text-xs font-semibold tracking-wide text-content-secondary">
            Initializing Atlas OS...
          </span>
        </div>
      </div>
    );
  }

  // State 5: Organization or membership loading failed — show recoverable error state with retry
  if (isAuthenticated && !isDemoMode && authError && !currentOrg) {
    return (
      <div className="min-h-screen bg-surface-canvas flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-surface-card rounded-2xl border border-border shadow-xl p-6 sm:p-8 text-center animate-in fade-in zoom-in-95 duration-200">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-4 shadow-2xs">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-content-primary mb-2">
            Failed to Load Organizations
          </h2>
          <p className="text-xs text-content-secondary mb-6 leading-relaxed">
            {authError}
          </p>
          <div className="flex flex-col gap-2.5">
            <Button
              variant="primary"
              onClick={() => refreshOrgData()}
              className="w-full justify-center"
              leftIcon={<RotateCcw className="w-4 h-4" />}
            >
              Retry Connection
            </Button>
            <Button
              variant="secondary"
              onClick={() => signOut()}
              className="w-full justify-center"
              leftIcon={<LogOut className="w-4 h-4" />}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // State 4: Confirmed zero organizations — redirect authenticated cloud user to mandatory onboarding
  if (
    isAuthenticated &&
    !isDemoMode &&
    !isLoadingAuth &&
    !isLoadingOrgData &&
    !authError &&
    (!currentOrg || organizations.length === 0)
  ) {
    if (['parent','student','employee','manager','teacher','school_accounts','admissions'].includes(portalEntry())) return <div className="mx-auto max-w-4xl p-6 space-y-4"><h1 className="text-xl font-bold">No assigned workspace for this portal</h1><p>Ask the workspace owner to invite your account and assign the required portal. A sign-in does not create a subscription or a student link.</p><Button onClick={()=>void signOut()}>Sign out and use another account</Button><PortalDirectory /></div>;
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <PortalGate><div style={industryTheme(tool?.category ?? eligibility?.businessCategory)} className="min-h-screen bg-surface-canvas text-content-primary flex flex-col">
      {/* Sidebar (Desktop persistent + Mobile off-canvas drawer) */}
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
      />

      {/* Header */}
      <Header
        collapsed={collapsed}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenQuickCreate={handleOpenQuickCreate}
        onOpenNewOrgModal={() => setIsNewOrgModalOpen(true)}
        onToggleMobileMenu={() => setIsMobileOpen((prev) => !prev)}
      />

      {/* Main Content Area */}
      <main
        className={`transition-all duration-200 ml-0 ${
          collapsed ? 'lg:ml-20' : 'lg:ml-64'
        } pt-20 px-3.5 sm:px-6 lg:px-8 pb-12 flex-1`}
      >
        <div className="mx-auto max-w-7xl w-full">
          {/* Offline Sync & Queue Status Indicator */}
          <div className="mb-4">
            <OfflineSyncIndicator key={workspaceKey} />
          </div>

          {/* Explicit Demo Sandbox Mode Banner */}
          {isDemoMode && (
            <div className="mb-5 p-3 sm:p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Demo Sandbox:</strong> Changes are stored in browser local storage only and will not persist to the cloud.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white/90 hover:bg-white text-xs border-amber-300/70"
                  onClick={exitDemoMode}
                >
                  Exit Demo Sandbox
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  className="text-xs"
                  onClick={() => setIsAuthModalOpen(true)}
                >
                  Sign In to Cloud
                </Button>
              </div>
            </div>
          )}

          {/* Business Eligibility and Subscription Status Banners (Live Cloud Mode) */}
          {isAuthenticated && !isDemoMode && currentOrg && (
            <>
              {authError && (
                <div
                  className="mb-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-950 text-xs flex items-start justify-between gap-3 animate-in fade-in"
                  data-testid="status-verification-error-banner"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-900">
                        Organization Status Verification Error
                      </div>
                      <p className="text-amber-800 leading-relaxed">
                        {authError}. Operational writes are temporarily paused to ensure data integrity.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 bg-white/90 hover:bg-white text-xs border-amber-300/70"
                    onClick={() => refreshOrgData()}
                    data-testid="retry-status-verification-btn"
                  >
                    Retry Verification
                  </Button>
                </div>
              )}

              {eligibility?.status === 'rejected' && (
                <div
                  className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-950 text-xs flex items-center justify-between gap-3 animate-in fade-in"
                  data-testid="eligibility-rejected-banner"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold text-rose-900">
                        Business Eligibility Rejected
                      </div>
                      <p className="text-rose-800 leading-relaxed">
                        {eligibility.rejectionReason ||
                          'This organization does not meet the ATLAS OS business model eligibility requirements for electrical distribution.'}{' '}
                        Operational write features are disabled.
                      </p>
                    </div>
                  </div>
                  {currentRole === 'owner' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 bg-white/90 hover:bg-white text-xs border-rose-300 text-rose-950"
                      onClick={() => setIsVerificationModalOpen(true)}
                      data-testid="resubmit-verification-btn"
                    >
                      Resubmit Verification
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 bg-white/90 hover:bg-white text-xs border-rose-300 text-rose-950"
                      onClick={() => navigate('/settings')}
                      data-testid="view-status-rejected-btn"
                    >
                      View Business Status
                    </Button>
                  )}
                </div>
              )}

              {eligibility?.status === 'review_required' && (
                <div
                  className="mb-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-950 text-xs flex items-center justify-between gap-3 animate-in fade-in"
                  data-testid="eligibility-review-banner"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-900">
                        Eligibility Declaration Pending Manual Review
                      </div>
                      <p className="text-amber-800 leading-relaxed">
                        Your business category or product lines declaration requires manual compliance review. Operational write access will remain paused until verified.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 bg-white/90 hover:bg-white text-xs border-amber-300 text-amber-950"
                    onClick={() => navigate('/settings')}
                    data-testid="view-status-review-btn"
                  >
                    View Business Status
                  </Button>
                </div>
              )}

              {eligibility?.status === 'approved' && !canWriteOperations && subscription?.status === 'trialing' && (
                <div
                  className="mb-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-950 text-xs flex items-center justify-between gap-3 animate-in fade-in"
                  data-testid="subscription-expired-banner"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-900">
                        7-Day Trial Expired
                      </div>
                      <p className="text-amber-800 leading-relaxed">
                        Your complimentary 7-day trial period has ended. Operational writes are disabled. Existing records remain accessible for statutory reporting and export.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 bg-white/90 hover:bg-white text-xs border-amber-300 text-amber-950"
                    onClick={() => navigate('/settings')}
                    data-testid="view-status-expired-btn"
                  >
                    View Business Status
                  </Button>
                </div>
              )}

              {!isDemoMode && !eligibility && !authError && !isSwitchingOrg && (
                <div
                  className="mb-5 p-3.5 rounded-xl bg-slate-500/10 border border-slate-500/20 text-slate-950 text-xs flex items-center justify-between gap-3 animate-in fade-in"
                  data-testid="eligibility-missing-banner"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900">
                        Business Eligibility Undeclared
                      </div>
                      <p className="text-slate-800 leading-relaxed">
                        This organization has not completed mandatory business model declaration.
                      </p>
                    </div>
                  </div>
                  {currentRole === 'owner' ? (
                    <Button
                      size="sm"
                      variant="primary"
                      className="shrink-0 text-xs font-semibold"
                      onClick={() => setIsVerificationModalOpen(true)}
                      data-testid="complete-verification-btn"
                    >
                      Complete Verification
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 bg-white/90 hover:bg-white text-xs border-slate-300"
                      onClick={() => navigate('/settings')}
                      data-testid="view-status-missing-btn"
                    >
                      View Business Status
                    </Button>
                  )}
                </div>
              )}
            </>
          )}

          {/* Unauthenticated Cloud Gate State */}
          {!isAuthenticated && !isDemoMode && !isLoadingAuth ? (
            <div className="p-8 text-center max-w-md mx-auto my-16 bg-surface-card rounded-2xl border border-border shadow-modal space-y-4 animate-in fade-in zoom-in-95">
              <div className="w-12 h-12 rounded-xl bg-atlas-100 text-atlas-600 mx-auto flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <a href="https://atlas-os-8328y.web.app/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-atlas-700"><span aria-hidden="true">←</span> Back to website</a>
              <h2 className="text-lg font-bold text-content-primary">{tool ? 'Sign in to ' + tool.name + (portalEntry() === 'workspace' ? '' : ' · ' + PORTALS[portalEntry()]) : 'Welcome to Atlas OS'}</h2>
              <p className="text-xs text-content-secondary leading-relaxed">
                {portalEntry() === 'workspace' ? tool?.description ?? 'Sign in to access your assigned organization.' : PORTAL_DESCRIPTIONS[portalEntry()]}
              </p>
              <div className="pt-2 flex flex-col gap-2.5">
                <Button
                  variant="primary"
                  className="w-full"
                  onClick={() => setIsAuthModalOpen(true)}
                >
                  Sign in
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={enterDemoMode}
                >
                  Explore sample workspace
                </Button>
              </div>
            </div>
          ) : (
            <React.Suspense key={workspaceKey} fallback={<RouteLoadingFallback />}>
              <Outlet />
            </React.Suspense>
          )}
          {!isAuthenticated && !isDemoMode && <PortalDirectory />}
        </div>
      </main>

      {/* Command Palette */}
      <CommandPalette
        key={workspaceKey}
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onOpenQuickCreate={handleOpenQuickCreate}
      />

      {/* New Organization Modal */}
      <NewOrgModal
        isOpen={isNewOrgModalOpen}
        onClose={() => setIsNewOrgModalOpen(false)}
      />

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />

      {/* Business Verification Modal */}
      <BusinessVerificationModal
        isOpen={isVerificationModalOpen}
        onClose={() => setIsVerificationModalOpen(false)}
      />
    </div></PortalGate>
  );
};
