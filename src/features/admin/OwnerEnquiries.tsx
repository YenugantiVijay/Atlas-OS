import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getOwnerSupabase } from '@/lib/owner-supabase';
import { ACCOUNT_PLANS, productName, type AccountPlan } from '@/features/account/account-model';
import { Button } from '@/components/ui/Button';

interface SalesEnquiry {
  id: string; product: string; plan: string; billing: string; kind: string; note: string;
  status: string; owner_note: string; follow_up: string | null; created_at: string; updated_at: string;
  email: string; display_name: string | null; company_name: string | null;
  activity: { product: string; event: string; count: number }[];
}
async function pipeline<T>(action: string, data: object): Promise<T> {
  const result = await getOwnerSupabase().rpc('atlas_enquiry_pipeline', { p_action: action, p_data: data });
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}
export function OwnerEnquiries({ account }: { account: string }) {
  const [page, setPage] = useState(0), [status, setStatus] = useState('');
  const query = useQuery({ queryKey: ['owner', account, 'enquiries', page, status], queryFn: () => pipeline<SalesEnquiry[]>('list', { offset: page * 25, status }) });
  return <section className="owner-panel"><div className="owner-section-heading"><h2>Customer enquiries</h2><label>Stage <select aria-label="Filter enquiry stage" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}><option value="">All stages</option>{['new', 'contacted', 'quoted', 'closed'].map(value => <option key={value} value={value}>{value}</option>)}</select></label></div><p>Explicit customer requests are shown first. Optional My Atlas activity is a signal of interest, never proof of purchase. Follow-up stages do not activate subscriptions.</p>
    {query.isPending ? <p role="status">Loading enquiries…</p> : query.isError ? <><p role="alert">{query.error.message}</p><Button onClick={() => void query.refetch()}>Retry</Button></> : <>{query.data.length === 0 && <p>No enquiries in this view.</p>}{query.data.map(row => <EnquiryRow key={row.id + row.updated_at} row={row} account={account} />)}<div className="owner-pagination"><Button variant="outline" disabled={page === 0} onClick={() => setPage(x => x - 1)}>Previous</Button><span>Page {page + 1}</span><Button variant="outline" disabled={query.data.length < 25} onClick={() => setPage(x => x + 1)}>Next</Button></div></>}
  </section>;
}
function EnquiryRow({ row, account }: { row: SalesEnquiry; account: string }) {
  const cache = useQueryClient();
  const [status, setStatus] = useState(row.status), [note, setNote] = useState(row.owner_note), [date, setDate] = useState(row.follow_up || '');
  const mutation = useMutation({ mutationFn: () => pipeline('update', { id: row.id, updated_at: row.updated_at, status, owner_note: note, follow_up: date }), onSuccess: () => cache.invalidateQueries({ queryKey: ['owner', account, 'enquiries'] }) });
  return <article style={{ borderTop: '1px solid #dce5ec', padding: '1.5rem 0' }}><h3>{row.display_name || row.email} {row.company_name && `· ${row.company_name}`}</h3><p>{row.email} · {row.created_at.slice(0, 10)}</p><p><strong>{productName(row.product)}</strong> · {ACCOUNT_PLANS[row.plan as AccountPlan]} · {row.billing} · {row.kind}</p>{row.note && <p>{row.note}</p>}{row.product === 'company' && <p>Separate Atlas People quotation and company subscription required.</p>}
    {row.activity.length > 0 && <details><summary>Consented account activity · last 30 days</summary><ul>{row.activity.map(event => <li key={event.product + event.event}>{productName(event.product)} · {event.event === 'product_view' ? 'Product selections' : 'Edition comparisons'}: {event.count}</li>)}</ul></details>}
    <form style={{ display: 'grid', gap: '.75rem', marginTop: '1rem', maxWidth: 650 }} onSubmit={event => { event.preventDefault(); mutation.mutate(); }}><label>Stage <select aria-label={`Stage for ${row.id}`} value={status} onChange={e => setStatus(e.target.value)}>{['new', 'contacted', 'quoted', 'closed'].map(value => <option key={value} value={value}>{value}</option>)}</select></label><label>Next follow-up <input type="date" value={date} onChange={e => setDate(e.target.value)} /></label><label>Private follow-up note <textarea maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label><Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : 'Save follow-up'}</Button>{mutation.isError && <p role="alert">{mutation.error.message}</p>}</form>
  </article>;
}
