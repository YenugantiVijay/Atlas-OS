import { getBusinessDate } from '@/lib/dates';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getOwnerSupabase } from '@/lib/owner-supabase';
import { Button } from '@/components/ui/Button';
interface Order {id:string;name:string;cycle:string;amount:number;payment_reference:string;updated_at:string}
async function review<T>(action:string,data:object):Promise<T>{const result=await getOwnerSupabase().rpc('people_payment_review',{p_action:action,p_data:data});if(result.error)throw new Error(result.error.message);return result.data as T;}
export function OwnerPeoplePayments({account}:{account:string}) {
 const [page,setPage]=useState(0);
 const query=useQuery({queryKey:['owner',account,'people-payments',page],queryFn:()=>review<Order[]>('list',{offset:page*25})});
 return <section className="owner-panel"><h2>Company payment verification</h2><p>Verify receipt in your bank first. References and screenshots alone do not confirm settlement. Approval records the purchase and activates only the company subscription in one transaction.</p>{query.isPending?<p role="status">Loading payment requests…</p>:query.isError?<p role="alert">{query.error.message}</p>:<>{query.data.length===0&&<p>No submitted company payments.</p>}{query.data.map(order=><ReviewRow key={order.id+order.updated_at} account={account} order={order}/>)}<Button variant="outline" disabled={page===0} onClick={()=>setPage(x=>x-1)}>Previous</Button><Button variant="outline" disabled={query.data.length<25} onClick={()=>setPage(x=>x+1)}>Next</Button></>}</section>;
}
function ReviewRow({account,order}:{account:string;order:Order}) {
 const [paidOn,setPaidOn]=useState(getBusinessDate());
 const [confirmed,setConfirmed]=useState(false),[amount,setAmount]=useState('');const cache=useQueryClient();
 const mutation=useMutation({mutationFn:(action:string)=>review(action,{id:order.id,updated_at:order.updated_at,confirmed,received_amount:amount||null,paid_on:paidOn}),onSuccess:()=>cache.invalidateQueries({queryKey:['owner',account]})});
 return <article className="my-4 space-y-3 border-t py-4"><h3>{order.name} · {order.cycle}</h3><p>Due ₹{Number(order.amount).toLocaleString('en-IN')} · Reference: {order.payment_reference}</p><label>Settled amount received <input aria-label={'Received amount for '+order.id} type="number" step="0.01" min="0" value={amount} onChange={event=>setAmount(event.target.value)}/></label><label className="block">Actual bank settlement date <input type="date" required max={getBusinessDate()} value={paidOn} onChange={event=>setPaidOn(event.target.value)}/></label><label className="block"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> I verified this transaction and exact amount in the receiving bank account.</label><Button disabled={!paidOn||!confirmed||Number(amount)!==Number(order.amount)||mutation.isPending} onClick={()=>mutation.mutate('approve')}>Verify payment & activate company</Button><Button variant="outline" disabled={mutation.isPending} onClick={()=>mutation.mutate('reject')}>Reject payment</Button>{mutation.isError&&<p role="alert">{mutation.error.message}</p>}</article>;
}
