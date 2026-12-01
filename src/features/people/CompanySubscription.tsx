import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrg } from '@/features/organizations/OrgContext';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ImageUpload } from '@/components/ui/ImageUpload';
import { Card } from '@/components/ui/Card';

interface CompanyStatus {
 trial: { startsAt: string; endsAt: string } | null;
 subscription: { status: string; endsAt: string | null; lifetime: boolean; trialEndsAt: string | null } | null;
 brandingAllowed: boolean;
 orders: { id: string; cycle: string; amount: number; status: string; payment_reference: string | null }[];
}
export async function companyRequest<T>(org: string, action: string, data: object = {}): Promise<T> {
 if (!supabase) throw new Error('Connect your company workspace first.');
 const result=await supabase.rpc('people_commerce',{p_org:org,p_action:action,p_data:data});
 if(result.error)throw new Error(result.error.message);
 return result.data as T;
}
export function CompanySubscription({ org }: { org: string }) {
 const workspace=useOrg(),cache=useQueryClient();
 const [cycle,setCycle]=useState(()=>{const value=new URLSearchParams(window.location.search).get('billing_cycle');return value && ['monthly','yearly','lifetime'].includes(value)?value:'yearly';}),[reference,setReference]=useState(''),[selected,setSelected]=useState(''),[notice,setNotice]=useState('');
 const id=useRef(crypto.randomUUID());
 const query=useQuery({queryKey:['company-commerce',org],queryFn:()=>companyRequest<CompanyStatus>(org,'status'),refetchInterval:30000});
 const change=useMutation({mutationFn:async({action,data}:{action:string;data?:object})=>companyRequest(org,action,data),onSuccess:async()=>{id.current=crypto.randomUUID();setNotice('Saved. Access changes only after a valid trial or verified payment.');await cache.invalidateQueries({queryKey:['company-commerce',org]});await workspace.refreshOrgData(org);}});
 if(query.isPending)return <Card><p role="status">Loading company subscription…</p></Card>;
 if(query.isError)return <Card><p role="alert">{query.error.message}</p><Button onClick={()=>void query.refetch()}>Retry</Button></Card>;
 const status=query.data;
 return <div className="space-y-5"><Card><h2 className="text-xl font-bold">Atlas People · company subscription</h2><p className="mt-2 text-sm">{status.subscription?.status || 'Not activated'} · {status.subscription?.lifetime?'Lifetime access · no renewal':status.subscription?.endsAt?`Paid through ${new Date(status.subscription.endsAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}`:status.trial?.endsAt?`Trial ends ${new Date(status.trial.endsAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}`:'Two calendar months free after company verification'}</p><p className="mt-2 text-sm text-content-secondary">One verified company · up to 25 staff records. HR, team lead and employee portals, attendance, leave, reports and reviewed payroll. No ERP access, automatic bank transfers or AI credits included.</p>
 {!status.trial && status.subscription?.status!=='active' && <Button className="mt-4" disabled={change.isPending} onClick={()=>change.mutate({action:'trial'})}>Start two-month free trial</Button>}
 <form className="mt-5 grid gap-3 sm:grid-cols-2" onSubmit={event=>{event.preventDefault();change.mutate({action:'order',data:{id:id.current,cycle}});}}><label className="text-sm">Choose a company plan<select className="mt-1 w-full rounded-lg border p-3" value={cycle} onChange={event=>{setCycle(event.target.value);id.current=crypto.randomUUID();}}><option value="monthly">People Orbit · ₹799 / month</option><option value="yearly">People Orbit Annual · ₹7,990 / year</option><option value="lifetime">People Orbit Lifetime · ₹29,990 once</option></select></label><div className="self-end"><Button type="submit" disabled={change.isPending||status.subscription?.lifetime}>Create payment request</Button></div></form>
 <p className="mt-3 text-xs text-content-secondary">Contact Atlas through your account support request for verified UPI/bank instructions before paying. Prices are the published introductory total; any changed tax or custom quote must be agreed before payment. References are declarations, not proof. An owner must verify the settled amount. No automatic renewal or debit.</p><p className="mt-2 text-xs text-content-secondary">Lifetime covers this company’s included Atlas People features for the service’s operating lifetime, subject to the 25-staff scope. Future paid products, AI, SMS and external services are excluded. Read these terms before paying.</p></Card>
 <Card><h2 className="text-lg font-bold">Your payment requests</h2>{status.orders.length===0?<p className="mt-2 text-sm">No payment requests yet.</p>:status.orders.map(order=><div key={order.id} className="mt-3 border-t pt-3"><p>{order.cycle} · ₹{Number(order.amount).toLocaleString('en-IN')} · {order.status}</p><small>{order.id}</small>{['awaiting_payment','rejected'].includes(order.status)&&<Button variant="outline" onClick={()=>{setSelected(order.id);setReference('');}}>Submit payment reference</Button>}</div>)}{selected&&<form className="mt-4 space-y-3" onSubmit={event=>{event.preventDefault();change.mutate({action:'payment',data:{id:selected,reference}});setSelected('');}}><Input label="UPI / bank transaction reference" required minLength={3} maxLength={100} value={reference} onChange={event=>setReference(event.target.value)}/><Button type="submit" disabled={change.isPending}>Send for verification</Button></form>}</Card>
 {status.brandingAllowed?<CompanyBranding org={org}/>:<Card><h2 className="font-bold">Company branding</h2><p className="mt-2 text-sm">Company name customization, logo and contact details unlock after payment verification. Trial workspaces keep their original registration name.</p></Card>}
 {notice&&<p role="status">{notice}</p>}{change.isError&&<p role="alert" className="text-red-700">{change.error.message}</p>}</div>;
}
function CompanyBranding({org}:{org:string}) {
 const workspace=useOrg(),[name,setName]=useState(workspace.currentOrg?.name||''),[logo,setLogo]=useState(workspace.currentOrg?.logoUrl||''),[email,setEmail]=useState(workspace.currentOrg?.email||''),[phone,setPhone]=useState(workspace.currentOrg?.phone||''),[address,setAddress]=useState(workspace.currentOrg?.addressLine1||'');
 const mutation=useMutation({mutationFn:()=>companyRequest(org,'branding',{name,logo,email,phone,address}),onSuccess:()=>workspace.refreshOrgData(org)});
 return <Card><h2 className="text-lg font-bold">Your company profile</h2><form className="mt-4 space-y-3" onSubmit={event=>{event.preventDefault();mutation.mutate();}}><Input label="Company display name" required minLength={2} maxLength={100} value={name} onChange={event=>setName(event.target.value)}/><ImageUpload label="Company logo" value={logo} onChange={setLogo} helperText="PNG/JPEG/WebP; small compressed logos only. SVG and remote URLs are not accepted."/><Input label="Company email" type="email" maxLength={120} value={email} onChange={event=>setEmail(event.target.value)}/><Input label="Phone" maxLength={30} value={phone} onChange={event=>setPhone(event.target.value)}/><Input label="Company address" maxLength={300} value={address} onChange={event=>setAddress(event.target.value)}/><Button type="submit" disabled={mutation.isPending}>Save company profile</Button>{mutation.isSuccess&&<p role="status">Company profile saved.</p>}{mutation.isError&&<p role="alert">{mutation.error.message}</p>}</form></Card>;
}
