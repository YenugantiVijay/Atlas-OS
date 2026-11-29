import {z} from 'zod';
import {getOwnerSupabase} from '@/lib/owner-supabase';
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const date=z.string().refine(value=>Number.isFinite(Date.parse(value)),'Invalid snapshot date');
export const ownerOperationsSchema=z.object({
 observed_at:date,pending_declarations:count,trial_workspaces:count,active_members:count,student_records:count,staff_records:count,stock_movements:count,issued_invoices:count,owner_seats:count.max(3),tables_without_rls:count,
 industries:z.array(z.object({product:z.string(),workspaces:count})),
 queue:z.array(z.object({id:z.string().uuid(),name:z.string(),category:z.string().nullable(),reason:z.enum(['Declaration review','Access expired','Access ending']),ends_at:date.nullable()})).max(12),
 events:z.array(z.object({id:z.string().regex(/^\d+$/),action:z.string(),entity_id:z.string().uuid(),created_at:date,actor_seat:z.number().int().min(1).max(3).nullable(),workspace:z.string().nullable()})).max(30),
});
export async function loadOwnerOperations(signal?:AbortSignal){
 const request=getOwnerSupabase().rpc('owner_operations');const {data,error}=await(signal?request.abortSignal(signal):request);
 if(error)throw new Error('Operational snapshot unavailable. Refresh or confirm the dashboard migration is installed.');
 const result=ownerOperationsSchema.safeParse(data);
 if(!result.success)throw new Error('The operational snapshot could not be verified. Refresh and check the dashboard version.');
 return result.data;
}
