import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useOrg} from '@/features/organizations/OrgContext';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {peopleRead,type Page} from '@/services/people.service';
import {Pager} from './Pager';
interface PeopleEvent {id:number|string;actor:string;action:string;subject:string|null;note:string|null;recorded_at:string}
export function PeopleAuditPage(){
 const {currentOrg,currentUser,currentRole,isDemoMode}=useOrg();const [page,setPage]=useState(0);
 const enabled=!!currentOrg&&!!currentUser&&!isDemoMode&&['owner','admin'].includes(currentRole??'');
 const q=useQuery({queryKey:['people-audit',currentOrg?.id,currentUser?.id,page],enabled,queryFn:()=>peopleRead<Page<PeopleEvent>>('payroll_read',currentOrg!.id,'audit',page)});
 return <div className="space-y-5"><header><h1 className="text-3xl font-bold">Company audit trail</h1><p className="mt-2 text-sm text-content-secondary">Recorded portal assignments, leave reviews, bank-record actions and payroll transitions. Full account numbers are excluded.</p></header><Card className="space-y-3">{!enabled?<p>Sign in as your company owner or administrator to review the audit trail.</p>:<>{q.isPending&&<p role="status">Loading recorded actions…</p>}{q.isError&&<><p role="alert">{q.error.message}</p><Button onClick={()=>void q.refetch()}>Retry</Button></>}{q.data?.count===0&&<p>No workforce actions have been recorded yet.</p>}{q.data?.rows.map(e=><article key={e.id} className="space-y-1 border-t border-border py-3 text-sm"><h2 className="font-semibold">{e.action.replace(/_/g,' ')}</h2><p>{new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(e.recorded_at))} · {e.actor===currentUser?.id?'You':'Member '+e.actor.slice(0,8)}</p>{e.note&&<p className="whitespace-pre-wrap break-words">{e.note}</p>}{e.subject&&<p className="break-all text-xs text-content-secondary">Record: {e.subject}</p>}</article>)}<Pager page={page} count={q.data?.count??0} onChange={setPage}/></>}</Card></div>;
}
