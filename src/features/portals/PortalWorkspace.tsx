import { companyPathAllowed } from '@/lib/company-routes';
import { useState } from 'react';
import { BusinessVerificationModal } from '@/features/organizations/BusinessVerificationModal';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useOrg } from '@/features/organizations/OrgContext';
import { supabase } from '@/lib/supabase';
import { INDUSTRY_TOOLS, type IndustryToolId } from '@/lib/industry-tools';
import { PORTALS, fixedProductEntry, invalidPortalEntry, portalEntry, portalHref, portalPathAllowed, productEntry, productName, type PortalId } from '@/lib/portal-entry';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import type { ReactNode } from 'react';

export interface PortalAccess { product: IndustryToolId; portals: PortalId[]; allowed: boolean }
export function usePortalAccess() {
  const { currentOrg, currentUser, isAuthenticated, isDemoMode } = useOrg();
  return useQuery({queryKey:['portal-access',currentOrg?.id,currentUser?.id,productEntry(),portalEntry()], enabled:!!currentOrg && !!currentUser && isAuthenticated && !isDemoMode,
    queryFn:async()=>{const {data,error}=await supabase!.rpc('atlas_portal_access',{p_org:currentOrg!.id,p_product:productEntry()??null,p_portal:portalEntry()});
      if(error || !data || !Array.isArray(data.portals) || !Object.prototype.hasOwnProperty.call(INDUSTRY_TOOLS,data.product)) throw new Error('Portal access could not be verified. Check your account permissions and confirm the product portal migration is installed.');
      return data as PortalAccess;},retry:false,refetchInterval:30_000,refetchOnWindowFocus:'always'});
}
export function PortalDirectory({ access }: {access?:PortalAccess}) {
  const product = productEntry() ?? fixedProductEntry();
  const [industry, setIndustry] = useState<IndustryToolId>(product && !['school','company'].includes(product) ? product : 'electrical');
  const entryLink = (id: IndustryToolId, portal: PortalId = 'workspace') => {
    const href = portalHref(id, portal);
    if (id !== 'company') return href;
    const target = new URL(import.meta.env.VITE_PEOPLE_APP_URL || 'https://atlas-os-8328y-people.web.app/');
    const entry = new URL(href); target.search = entry.search; target.hash = '/people'; return target.href;
  };
  if (access) return <Card className="space-y-4"><h2 className="text-xl font-bold">Your assigned access</h2><p className="text-sm text-content-secondary">{INDUSTRY_TOOLS[access.product].name}. Your administrator controls the records and actions available to you.</p><div className="flex flex-wrap gap-2">{access.portals.map(portal => <a key={portal} href={entryLink(access.product, portal)} className="rounded-lg border border-border px-3 py-2 text-sm font-semibold text-teal-800">{PORTALS[portal]} sign in</a>)}</div></Card>;
  const products = product ? [product] : [industry, 'school', 'company'] as IndustryToolId[];
  return <Card className="space-y-4"><h2 className="text-xl font-bold">Choose your product</h2><p className="text-sm text-content-secondary">Sign in with your own account. Your organization assigns your access; choosing a product does not unlock another subscription.</p>
    <div className="grid gap-4 md:grid-cols-3">{products.map(id => <section key={id === 'school' || id === 'company' ? id : 'erp'} className="min-w-0 rounded-xl border border-border p-5 space-y-4">
      <h3 className="font-semibold">{id === 'school' ? 'School Management' : id === 'company' ? 'Atlas People' : product ? INDUSTRY_TOOLS[id].name : 'Business ERP'}</h3>
      <p className="text-sm text-content-secondary">{id === 'school' ? 'Students, attendance, admissions and school fees.' : id === 'company' ? 'One company portal with Owner/CEO, HR, Team Lead and Employee dashboards included in your company plan.' : 'Sales, stock, invoices, payments and business accounts.'}</p>
      {!product && id !== 'school' && id !== 'company' && <label className="block space-y-2 text-sm"><span>Business type</span><select value={industry} onChange={event => setIndustry(event.target.value as IndustryToolId)} className="min-w-0 max-w-full w-full rounded-lg border border-border bg-surface-card p-2">{Object.entries(INDUSTRY_TOOLS).filter(([key]) => !['school','company'].includes(key)).map(([key, tool]) => <option key={key} value={key}>{tool.name}</option>)}</select></label>}
      <a href={entryLink(id, id === 'company' ? 'owner' : 'workspace')} className="inline-flex rounded-lg bg-teal-700 px-4 py-3 text-sm font-semibold text-white">{id === 'company' ? 'Company sign in' : id === 'school' ? 'School sign in' : 'ERP sign in'}</a>
      {id === 'school' && <details className="text-sm"><summary className="cursor-pointer font-semibold text-teal-800">Parent or student access</summary><div className="mt-3 flex flex-wrap gap-3">{(['parent','student'] as PortalId[]).map(portal => <a key={portal} href={entryLink(id,portal)} className="underline">{PORTALS[portal]} sign in</a>)}</div><p className="mt-2 text-content-secondary">Use the account linked by your school.</p></details>}
      {id === 'company' && <details className="text-sm"><summary className="cursor-pointer font-semibold text-teal-800">Included staff portals</summary><p className="mt-2 text-content-secondary">All four role dashboards share one company plan. No separate portal fees; the plan’s staff limit applies. The owner assigns access.</p><div className="mt-3 flex flex-wrap gap-3">{(['hr','team_lead','employee'] as PortalId[]).map(portal => <a key={portal} href={entryLink(id,portal)} className="underline">{PORTALS[portal]} sign in</a>)}</div></details>}
    </section>)}</div>
  </Card>;
}
export function PortalGate({children}:{children:ReactNode}) {
  const {currentOrg,isAuthenticated,isDemoMode,signOut,eligibility,currentRole}=useOrg(); const access=usePortalAccess(); const [review,setReview]=useState(false); const location=useLocation(); const navigate=useNavigate();
  // Rejected workspaces retain the existing identity-review recovery screen; server reads/writes remain denied.
  if((productEntry()==='company'||eligibility?.businessCategory==='company_workforce'||access.data?.product==='company')&&!companyPathAllowed(location.pathname))return <Card className="space-y-3"><h1 className="text-xl font-bold">Atlas People workspace</h1><p>This company subscription includes workforce tools. Trading and school products use separate workspaces and subscriptions.</p><Button onClick={()=>navigate('/people')}>Open company portal</Button></Card>;
  if(invalidPortalEntry()) return <Card><h1 className="font-bold">Unknown product or portal</h1><p>Choose a supported entry point below.</p><PortalDirectory /></Card>;
  if(!isAuthenticated || isDemoMode || !currentOrg || eligibility?.status === 'rejected')return <>{children}</>;
  if(access.isPending)return <Card role="status">Verifying product subscription and portal permissions…</Card>;
  if(access.isError)return <Card className="space-y-3"><p role="alert">{access.error.message}</p><Button onClick={()=>void access.refetch()}>Retry portal access</Button><Button variant="outline" onClick={()=>void signOut()}>Sign out</Button>{currentRole === 'owner' && <Button variant="outline" onClick={()=>setReview(true)}>Review workspace product</Button>}{review && currentRole === 'owner' && <BusinessVerificationModal isOpen onClose={()=>{setReview(false);void access.refetch();}}/>}</Card>;
  if(!access.data?.allowed)return <div className="space-y-4"><Card><h1 className="text-xl font-bold">This portal is not assigned to your account</h1><p className="mt-2 text-sm">{productName(access.data?.product)} is bound to this workspace. Ask the owner for the appropriate role or use an assigned portal below.</p></Card><PortalDirectory access={access.data}/><Button variant="outline" onClick={()=>void signOut()}>Sign out and use another account</Button></div>;
  if(!portalPathAllowed(portalEntry(),location.pathname))return <Card className="space-y-3"><h1 className="text-xl font-bold">Use your assigned portal</h1><p>This page is outside the selected portal.</p><Button onClick={()=>navigate(['employee','manager','hr','team_lead'].includes(portalEntry())?'/people':'/school')}>Open my portal</Button></Card>;
  return <>{children}</>;
}
export function PortalsPage(){const access=usePortalAccess();return <PortalDirectory access={access.data}/>;}
