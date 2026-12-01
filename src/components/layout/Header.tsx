import { portalEntry, PORTALS } from '@/lib/portal-entry';
import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Search,
  Plus,
  Building2,
  ChevronDown,
  Check,
  Shield,
  Camera,
  LogOut,
  Sparkles,
  Cloud,
  Menu,
  RefreshCw,
} from 'lucide-react';
import { useOrg } from '@/features/organizations/OrgContext';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { ImageUpload } from '@/components/ui/ImageUpload';
import { useToast } from '@/components/ui/Toast';
import { getRoleBadgeVariant, hasPermission, Action } from '@/lib/permissions';
import { toolQuickOrder, useIndustryTool } from '@/hooks/useIndustryTool';
import { AuthModal } from '@/features/auth/AuthModal';
import { offlineQueue, OFFLINE_QUEUE_EVENT } from '@/lib/offline-queue';
import { flushOfflineSync, initOfflineSyncListener } from '@/lib/offline-sync';

export interface HeaderProps {
  collapsed: boolean;
  onOpenCommandPalette: () => void;
  onOpenQuickCreate: (type?: string) => void;
  onOpenNewOrgModal: () => void;
  onToggleMobileMenu?: () => void;
}

const ROUTE_BREADCRUMBS: Record<string, { section?: string; label: string }> = {
  '/': { label: 'Dashboard' },
  '/support': { label: 'Support' },
  '/portals': { label: 'My Portals' },
  '/school': { section: 'School', label: 'School Management' },
  '/retail-desk': { section: 'Retail & Distribution', label: 'Retail & Distribution' },
  '/studio-jobs': { section: 'Banner & Print Studio', label: 'Print Job Board' },
  '/ice-cream-counter': { section: 'Ice Cream Stalls', label: 'Stall Counter' },
  '/cold-chain': { section: 'Ice Cream Distribution', label: 'Distribution Desk' },
  '/ecommerce': { section: 'Sales Operations', label: 'E-commerce Orders' },
  '/orders': { section: 'Sales Operations', label: 'Sales Orders' },
  '/pos': { section: 'Sales Operations', label: 'Retail Counter' },
  '/counter-shift': { section: 'Sales Operations', label: 'Counter Shift' },
  '/quotations': { section: 'Sales Operations', label: 'Quotations' },
  '/customers': { section: 'Sales Operations', label: 'Customers' },
  '/products': { section: 'Inventory & Stock', label: 'Products & SKUs' },
  '/import-preview': { section: 'Inventory & Stock', label: 'Catalog Import' },
  '/stock-count': { section: 'Inventory & Stock', label: 'Stock Count & Expiry' },
  '/inventory': { section: 'Inventory & Stock', label: 'Stock Movements' },
  '/purchase-orders': { section: 'Purchasing', label: 'Purchase Orders' },
  '/receiving': { section: 'Purchasing', label: 'Goods Receiving' },
  '/receiving/follow-up': { section: 'Purchasing', label: 'Supplier Follow-Up' },
  '/supplier-prices': { section: 'Purchasing', label: 'Supplier Price History' },
  '/suppliers': { section: 'Purchasing', label: 'Suppliers & Vendors' },
  '/invoices': { section: 'Finance & Accounts', label: 'Tax Invoices' },
  '/payments': { section: 'Finance & Accounts', label: 'Payments & Ledger' },
  '/reports/sales-receipts': { section: 'Finance & Accounts', label: 'Sales & Receipts' },
  '/ai': { section: 'Intelligence', label: 'ATLAS AI Assistant' },
  '/people': { section: 'People', label: 'People Dashboard' },
  '/payroll': { section: 'People', label: 'Payroll' },
  '/bank-accounts': { section: 'People', label: 'Bank Records' },
  '/attendance/my': { section: 'People', label: 'Employee Attendance' },
  '/team': { section: 'Administration', label: 'Team & Access' },
  '/team/staff': { section: 'Administration', label: 'Staff & Pay Setup' },
  '/team/advances': { section: 'Administration', label: 'Staff Advances' },
  '/attendance': { section: 'Administration', label: 'Staff Attendance' },
  '/audit': { section: 'Administration', label: 'Audit Trail' },
  '/integrations': { section: 'Administration', label: 'India Ecosystem' },
  '/settings': { section: 'Administration', label: 'Org Settings' },
};

function getInitials(name?: string | null): string {
  if (!name || !name.trim() || name.trim().toLowerCase() === 'user') return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

export const Header: React.FC<HeaderProps> = ({
  collapsed,
  onOpenCommandPalette,
  onOpenQuickCreate,
  onOpenNewOrgModal,
  onToggleMobileMenu,
}) => {
  const {
    currentOrg,
    organizations,
    switchOrganization,
    currentRole,
    currentUser,
    updateCurrentUser,
    isAuthenticated,
    isLoadingAuth,
    signOut,
  } = useOrg();
  const { showToast } = useToast();
  const location = useLocation();

  const [isOrgDropdownOpen, setIsOrgDropdownOpen] = useState(false);
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Dropdown container refs for detecting clicks anywhere outside on the site
  const orgDropdownRef = useRef<HTMLDivElement>(null);
  const quickCreateRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Profile Edit Modal State
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [editFullName, setEditFullName] = useState(currentUser?.fullName || '');
  const [editEmail, setEditEmail] = useState(currentUser?.email || '');
  const [editAvatarUrl, setEditAvatarUrl] = useState(currentUser?.avatarUrl || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Offline Sync State
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const updateCount = () => {
      if (currentOrg?.id) {
        const summary = offlineQueue.getSummary(currentOrg.id);
        setOfflinePendingCount(summary.pending);
      } else {
        setOfflinePendingCount(0);
      }
    };

    updateCount();

    window.addEventListener(OFFLINE_QUEUE_EVENT, updateCount);
    window.addEventListener('storage', updateCount);

    const cleanupSync = initOfflineSyncListener(() => currentOrg?.id);

    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, updateCount);
      window.removeEventListener('storage', updateCount);
      cleanupSync();
    };
  }, [currentOrg?.id]);

  const handleSyncNow = async () => {
    if (isSyncing || !currentOrg?.id) return;
    setIsSyncing(true);
    try {
      const res = await flushOfflineSync(currentOrg.id);
      if (res.succeeded > 0) {
        showToast('success', 'Sync Complete', `Synchronized ${res.succeeded} queued action(s) to cloud.`);
      } else if (res.failed > 0) {
        showToast('warning', 'Sync Issues', `${res.failed} action(s) failed to sync. Review offline queue.`);
      } else if (res.pendingRemaining > 0) {
        showToast('info', 'Sync Pending', 'Some offline actions are still awaiting server confirmation.');
      } else {
        showToast('info', 'Up to Date', 'All offline actions are synchronized.');
      }
    } catch (err: any) {
      showToast('error', 'Sync Failed', err?.message || 'Unable to complete offline queue sync.');
    } finally {
      setIsSyncing(false);
      if (currentOrg?.id) {
        const summary = offlineQueue.getSummary(currentOrg.id);
        setOfflinePendingCount(summary.pending);
      }
    }
  };

  const currentBreadcrumb = ROUTE_BREADCRUMBS[location.pathname] || { label: 'Dashboard' };

  const tool = useIndustryTool();
  const availableQuickActions = (tool?.id==='company' ? [] : [
    { label: 'New Product', type: 'product', action: 'products:create' as Action },
    { label: 'New Customer', type: 'customer', action: 'customers:manage' as Action },
    { label: 'New Quotation', type: 'quotation', action: 'quotations:create' as Action },
    { label: toolQuickOrder(tool).label, type: 'order', action: 'orders:create' as Action },
    { label: 'Record Payment', type: 'payment', action: 'payments:record' as Action },
  ]).filter((act) => (['workspace','owner','school_admin'].includes(portalEntry())) && (tool?.id !== 'school' || act.type === 'order') && hasPermission(currentRole, act.action));

  // Global click-outside listener to close dropdowns when clicking anywhere on the site
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (orgDropdownRef.current && !orgDropdownRef.current.contains(target)) {
        setIsOrgDropdownOpen(false);
      }
      if (quickCreateRef.current && !quickCreateRef.current.contains(target)) {
        setIsQuickCreateOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOrgDropdownOpen(false);
        setIsQuickCreateOpen(false);
        setIsUserMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      setEditFullName(currentUser.fullName || '');
      setEditEmail(currentUser.email || '');
      setEditAvatarUrl(currentUser.avatarUrl || '');
    } else {
      setEditFullName('');
      setEditEmail('');
      setEditAvatarUrl('');
    }
  }, [currentUser]);

  const handleOpenProfileModal = () => {
    setEditFullName(currentUser?.fullName || '');
    setEditEmail(currentUser?.email || '');
    setEditAvatarUrl(currentUser?.avatarUrl || '');
    setIsUserMenuOpen(false);
    setIsProfileModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFullName.trim()) {
      showToast('error', 'Name Required', 'Please enter your full name.');
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateCurrentUser({
        fullName: editFullName.trim(),
        email: editEmail.trim(),
        avatarUrl: editAvatarUrl,
      });

      showToast('success', 'Profile Updated', 'Your profile details and image have been updated.');
      setIsProfileModalOpen(false);
    } catch (err: any) {
      showToast('error', 'Failed to update profile', err.message);
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <>
      <header
        className={`fixed top-0 right-0 z-20 flex h-16 items-center justify-between border-b border-border bg-white/95 backdrop-blur-md px-4 sm:px-6 transition-all duration-200 left-0 ${
          collapsed ? 'lg:left-20' : 'lg:left-64'
        }`}
      >
        {/* Left: Hamburger, Organization Selector & Live Cloud status */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 mr-2">
          {onToggleMobileMenu && (
            <button
              type="button"
              onClick={onToggleMobileMenu}
              className="p-2 -ml-1 shrink-0 rounded-xl text-content-secondary hover:bg-slate-100 hover:text-content-primary lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-atlas-500"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          {/* Organization Selector */}
          <div ref={orgDropdownRef} className="relative min-w-0">
            <button
              onClick={() => {
                setIsOrgDropdownOpen((prev) => !prev);
                setIsQuickCreateOpen(false);
                setIsUserMenuOpen(false);
              }}
              aria-label={`Switch organization: ${currentOrg?.name || 'No organization selected'}`}
              aria-expanded={isOrgDropdownOpen}
              className={`flex h-9 items-center gap-2 rounded-xl border border-border/80 bg-slate-50/70 px-3 text-xs font-semibold text-content-primary hover:border-slate-300 hover:bg-slate-100/70 transition-colors shadow-2xs ${
                isOrgDropdownOpen ? 'border-atlas-400 bg-atlas-50/50 ring-2 ring-atlas-100' : ''
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-atlas-600 shrink-0" />
              <span className="max-w-[120px] sm:max-w-[180px] md:max-w-[220px] truncate">
                {currentOrg?.name || 'Select Organization'}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-content-muted transition-transform duration-200 shrink-0 ${
                  isOrgDropdownOpen ? 'rotate-180 text-atlas-700' : ''
                }`}
              />
            </button>

            {isOrgDropdownOpen && (
              <div className="absolute left-0 mt-1.5 w-64 rounded-2xl border border-border bg-white p-1.5 shadow-dropdown z-50 animate-in fade-in zoom-in-95">
                <div className="px-2.5 py-1.5 text-2xs font-bold uppercase tracking-wider text-content-muted">
                  Organizations
                </div>
                {organizations.map((org) => (
                  <button
                    key={org.id}
                    onClick={() => {
                      switchOrganization(org.id);
                      setIsOrgDropdownOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs text-left transition-colors ${
                      org.id === currentOrg?.id
                        ? 'bg-atlas-50 text-atlas-900 font-semibold border border-atlas-200/60'
                        : 'text-content-primary hover:bg-slate-50'
                    }`}
                  >
                    <div className="truncate">
                      <div className="truncate font-medium">{org.name}</div>
                      <div className="text-2xs text-content-secondary truncate">
                        {[org.city, org.state].filter(Boolean).join(', ') || 'Location not set'}
                      </div>
                    </div>
                    {org.id === currentOrg?.id && <Check className="w-4 h-4 text-atlas-600 shrink-0" />}
                  </button>
                ))}
                <div className="my-1 border-t border-border" />
                <button
                  onClick={() => {
                    setIsOrgDropdownOpen(false);
                    onOpenNewOrgModal();
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-atlas-700 font-semibold hover:bg-atlas-50 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Organization</span>
                </button>
              </div>
            )}
          </div>

          {/* Backend / Cloud status indicator with subtle animation */}
          <button
            type="button"
            onClick={() => !isAuthenticated && setIsAuthModalOpen(true)}
            title={
              isAuthenticated
                ? 'Authenticated Cloud Workspace (Supabase Configured)'
                : 'Operating in local demo mode. Click to sign in to Supabase.'
            }
            className={`hidden md:inline-flex h-9 items-center gap-2 px-3 rounded-xl border text-xs font-medium transition-all shadow-2xs ${
              isAuthenticated
                ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-800'
                : 'bg-amber-50/90 border-amber-200 text-amber-800 hover:bg-amber-100/90 cursor-pointer'
            }`}
          >
            {isAuthenticated ? (
              <>
                <span className="cloud-live-signal shrink-0" aria-hidden="true">
                  <span className="cloud-live-signal-ripple" />
                  <span className="cloud-live-signal-core" />
                </span>
                <Cloud className="w-3.5 h-3.5 text-emerald-600 cloud-breathe-icon shrink-0" />
                <span className="font-semibold tracking-tight">Live Cloud</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="font-semibold tracking-tight">Demo Mode · Sign In</span>
              </>
            )}
          </button>

          {/* Offline Pending Sync Badge with manual trigger */}
          {offlinePendingCount > 0 && (
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              title={`${offlinePendingCount} action(s) pending sync. Click to sync now.`}
              aria-label={`${offlinePendingCount} pending actions, click to sync now`}
              className="inline-flex h-9 items-center gap-1.5 px-2.5 sm:px-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100/90 text-xs font-semibold transition-all shadow-2xs cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-700 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : `${offlinePendingCount} pending`}</span>
              <span className="hidden lg:inline text-2xs text-amber-700 font-normal underline ml-0.5">Sync now</span>
            </button>
          )}

          {/* Breadcrumb Trail (Desktop) */}
          <nav
            aria-label="Breadcrumb"
            className="hidden xl:flex items-center gap-1.5 text-xs text-content-secondary ml-2 pl-3 border-l border-border/60"
          >
            {currentBreadcrumb.section && (
              <>
                <span className="text-content-muted font-normal">{currentBreadcrumb.section}</span>
                <span className="text-content-muted/50" aria-hidden="true">/</span>
              </>
            )}
            <span className="font-semibold text-content-primary">{portalEntry() === 'workspace' ? currentBreadcrumb.label : PORTALS[portalEntry()]}</span>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Command Palette Trigger */}
          <button
            onClick={onOpenCommandPalette}
            aria-label="Search Atlas OS"
            className="flex h-9 items-center gap-2 rounded-xl border border-border/80 bg-slate-50/70 px-2.5 sm:px-3 text-xs text-content-secondary hover:border-slate-300 hover:bg-slate-100/70 hover:text-content-primary transition-colors shadow-2xs"
          >
            <Search className="w-3.5 h-3.5 text-content-muted" />
            <span className="hidden sm:inline">Search...</span>
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-border bg-white font-mono text-2xs text-content-secondary shadow-2xs">
              Ctrl+K
            </kbd>
          </button>

          {/* Quick Create Button & Dropdown */}
          {availableQuickActions.length > 0 && (
            <div ref={quickCreateRef} className="relative">
              <button
                type="button"
                aria-label="Quick Create"
                aria-expanded={isQuickCreateOpen}
                onClick={() => {
                  setIsQuickCreateOpen((prev) => !prev);
                  setIsOrgDropdownOpen(false);
                  setIsUserMenuOpen(false);
                }}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-atlas-700 hover:bg-atlas-800 active:bg-atlas-900 px-3 sm:px-3.5 text-xs font-semibold text-white shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-atlas-400"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Quick Create</span>
              </button>

              {isQuickCreateOpen && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-2xl border border-border bg-white p-1 shadow-dropdown z-50 animate-in fade-in zoom-in-95">
                  <div className="px-2.5 py-1 text-2xs font-bold uppercase tracking-wider text-content-muted">
                    Create Record
                  </div>
                  {availableQuickActions.map((act) => (
                    <button
                      key={act.type}
                      onClick={() => {
                        setIsQuickCreateOpen(false);
                        onOpenQuickCreate(act.type);
                      }}
                      className="w-full flex items-center px-2.5 py-2 text-xs rounded-xl text-content-primary hover:bg-atlas-50 hover:text-atlas-900 text-left transition-colors font-medium"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Distinct user identity: organization already appears in the workspace switcher. */}
          <div ref={userMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsUserMenuOpen((prev) => !prev);
                setIsOrgDropdownOpen(false);
                setIsQuickCreateOpen(false);
              }}
              aria-label="User Profile & Shop Menu"
              title="User Profile & Shop Menu"
              aria-expanded={isUserMenuOpen}
              className={'group inline-flex h-10 max-w-[235px] items-center gap-2 rounded-xl border bg-white px-1.5 pr-2.5 text-left shadow-sm transition-colors hover:border-atlas-300 hover:bg-atlas-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-atlas-500 lg:max-w-[290px] 2xl:max-w-[345px] ' +
                (isUserMenuOpen ? 'border-atlas-400 bg-atlas-50/50 ring-2 ring-atlas-100' : 'border-slate-200')}
            >
              <span className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border border-atlas-200 bg-atlas-100 text-[11px] font-bold text-atlas-800">
                {currentUser?.avatarUrl ? (
                  <img src={currentUser.avatarUrl}
                    alt={currentUser.fullName || 'User avatar'}
                    className="h-full w-full object-cover"/>
                ) : (
                  <span>{getInitials(currentUser?.fullName || currentUser?.email || 'User')}</span>
                )}
              </span>
              <span className="hidden min-w-0 flex-col justify-center lg:flex">
                <span className="block max-w-[145px] truncate text-xs font-bold leading-4 text-[#142B4D] 2xl:max-w-[205px]"
                  title={currentUser?.fullName || currentUser?.email || 'User'}>
                  {currentUser?.fullName || currentUser?.email || (isLoadingAuth ? 'Loading...' : 'User')}
                </span>
                <span className="block text-[10px] font-medium capitalize leading-4 text-atlas-700">
                  {currentRole || 'No Role'}
                </span>
              </span>
              <ChevronDown
                className={'h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 group-hover:text-atlas-700 ' +
                  (isUserMenuOpen ? 'rotate-180 text-atlas-700' : '')}
              />
            </button>

            {/* Profile Dropdown */}
            {isUserMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl border border-border bg-white p-3 shadow-dropdown z-50 animate-in fade-in zoom-in-95">
                {/* User Profile Header Card */}
                <div className="p-3 border border-border/70 rounded-xl bg-slate-50/70 mb-2.5">
                  <div className="flex items-center gap-3">
                    <div className="relative w-11 h-11 rounded-full overflow-hidden bg-atlas-100 text-atlas-800 font-bold text-sm flex items-center justify-center border border-atlas-200 shadow-xs shrink-0">
                      {currentUser?.avatarUrl ? (
                        <img
                          src={currentUser.avatarUrl}
                          alt={currentUser.fullName || 'User avatar'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{getInitials(currentUser?.fullName || currentUser?.email || 'User')}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-content-primary leading-tight truncate">
                        {currentUser?.fullName ||
                          (currentUser?.email
                            ? currentUser.email.split('@')[0]
                            : isLoadingAuth
                            ? 'Loading...'
                            : 'User')}
                      </div>
                      <div className="text-xs font-medium text-content-secondary truncate mt-0.5">
                        {currentUser?.email || (isLoadingAuth ? 'Loading account...' : 'No email set')}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        <Badge variant={getRoleBadgeVariant(currentRole)} size="sm">
                          {currentRole || 'No Role'}
                        </Badge>
                        {currentOrg?.name && (
                          <span className="text-2xs text-content-muted font-medium truncate max-w-[130px]">
                            {currentOrg.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actions Navigation */}
                <div className="space-y-1">
                  <button
                    onClick={handleOpenProfileModal}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-content-primary hover:bg-atlas-50 hover:text-atlas-900 transition-colors text-left group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-atlas-100 text-atlas-700 flex items-center justify-center group-hover:bg-atlas-200 group-hover:scale-105 transition-all shrink-0">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-content-primary group-hover:text-atlas-900">
                        Edit Profile & Photo
                      </div>
                      <div className="text-xs text-content-muted font-normal truncate">
                        Change avatar image, name & contact
                      </div>
                    </div>
                  </button>

                  {hasPermission(currentRole, 'org:manage') && (
                    <a
                      href="#/settings"
                      onClick={() => setIsUserMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-content-primary hover:bg-atlas-50 hover:text-atlas-900 transition-colors text-left group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-content-secondary flex items-center justify-center group-hover:bg-atlas-100 group-hover:text-atlas-700 transition-colors shrink-0 border border-border/80">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-content-primary group-hover:text-atlas-900">
                          Organization Settings
                        </div>
                        <div className="text-xs text-content-muted font-normal truncate">
                          Legal GSTIN, store address & business details
                        </div>
                      </div>
                    </a>
                  )}

                  {hasPermission(currentRole, 'members:manage') && (
                    <a
                      href="#/team"
                      onClick={() => setIsUserMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-content-primary hover:bg-atlas-50 hover:text-atlas-900 transition-colors text-left group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-content-secondary flex items-center justify-center group-hover:bg-atlas-100 group-hover:text-atlas-700 transition-colors shrink-0 border border-border/80">
                        <Shield className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-content-primary group-hover:text-atlas-900">
                          Team & Memberships
                        </div>
                        <div className="text-xs text-content-muted font-normal truncate">
                          Invite staff, manage roles & RBAC permissions
                        </div>
                      </div>
                    </a>
                  )}

                  {/* Auth Actions: Sign Out or Sign In */}
                  <div className="pt-2 border-t border-border mt-2">
                    {isAuthenticated ? (
                      <button
                        onClick={async () => {
                          setIsUserMenuOpen(false);
                          await signOut();
                          showToast('info', 'Signed Out', 'You have been disconnected from Supabase.');
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-rose-700 hover:bg-rose-50 transition-colors text-left group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center group-hover:bg-rose-200 transition-colors shrink-0">
                          <LogOut className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-rose-700">Sign Out</div>
                          <div className="text-xs text-rose-500 font-normal truncate">
                            Disconnect active Supabase session
                          </div>
                        </div>
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          setIsAuthModalOpen(true);
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-atlas-700 hover:bg-atlas-50 transition-colors text-left group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-atlas-100 text-atlas-700 flex items-center justify-center group-hover:bg-atlas-200 transition-colors shrink-0">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-atlas-900">Sign In to Cloud</div>
                          <div className="text-xs text-content-muted font-normal truncate">
                            Switch from Demo to Live Supabase
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Edit Profile & Photo Modal */}
      <Modal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        title="Edit Profile & Avatar"
        description="Update your personal account credentials and profile photo displayed in ATLAS OS."
        maxWidth="md"
      >
        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="flex flex-col items-center justify-center py-2">
            <ImageUpload
              value={editAvatarUrl}
              onChange={setEditAvatarUrl}
              label="Profile Photo"
              shape="square"
            />
            <p className="text-xs text-content-muted mt-2 text-center">
              Upload a clear square picture for your shop avatar badge.
            </p>
          </div>

          <div className="space-y-4">
            <Input
              label="Full Name"
              placeholder="Enter your full name"
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              required
            />

            <Input
              label="Email Address"
              type="email"
              placeholder="Enter your email address"
              value={editEmail}
              disabled
              helperText="Email is bound to your account identity and cannot be changed here."
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-border">
            <button
              type="button"
              onClick={() => setIsProfileModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold text-content-secondary hover:text-content-primary rounded-xl border border-border hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingProfile}
              className="px-4 py-2 text-sm font-semibold text-white bg-atlas-600 hover:bg-atlas-700 active:bg-atlas-800 rounded-xl shadow-xs transition-colors disabled:opacity-50"
            >
              {isSavingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cloud Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
    </>
  );
};
