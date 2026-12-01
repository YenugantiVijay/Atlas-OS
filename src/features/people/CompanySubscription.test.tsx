import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CompanySubscription } from './CompanySubscription';
import { OwnerPeoplePayments } from '@/features/admin/OwnerPeoplePayments';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),refresh:vi.fn(),paid:false,orders:[] as object[]}));
vi.mock('@/lib/supabase',()=>({supabase:{rpc:mocks.rpc}}));
vi.mock('@/lib/owner-supabase',()=>({getOwnerSupabase:()=>({rpc:mocks.rpc})}));
vi.mock('@/features/organizations/OrgContext',()=>({useOrg:()=>({currentOrg:{id:'company-a',name:'Fictional company'},refreshOrgData:mocks.refresh})}));
const view=(element=<CompanySubscription org="company-a"/>)=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{element}</QueryClientProvider>);
describe('Separate company subscription and manual verification',()=>{
 beforeEach(()=>{vi.clearAllMocks();mocks.paid=false;mocks.orders=[];mocks.refresh.mockResolvedValue(undefined);mocks.rpc.mockImplementation(async(name:string,args:{p_action:string})=>({error:null,data:name==='people_payment_review'?mocks.orders:args.p_action==='status'?{trial:null,subscription:{status:'trialing',lifetime:false,endsAt:null},brandingAllowed:mocks.paid,orders:mocks.orders}:{saved:true}}));});
 it('shows the free trial and separate plans without unlocking branding or accepting an amount from the customer',async()=>{
  view();await screen.findByText('Atlas People · company subscription');
  expect(screen.queryByLabelText(/Company display name/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Create payment request'}));
  await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('people_commerce',expect.objectContaining({p_action:'order',p_data:expect.objectContaining({cycle:'yearly'})})));
  const order=mocks.rpc.mock.calls.find(call=>call[1].p_action==='order')?.[1];expect(order.p_data).not.toHaveProperty('amount');
  expect(mocks.rpc.mock.calls.some(call=>call[0]==='people_payment_review')).toBe(false);
 });
 it('allows company profile details only after server-confirmed payment',async()=>{
  mocks.paid=true;view();await screen.findByLabelText(/Company display name/);
  await userEvent.clear(screen.getByLabelText(/Company display name/));await userEvent.type(screen.getByLabelText(/Company display name/),'Paid fictional brand');
  await userEvent.click(screen.getByRole('button',{name:'Save company profile'}));
  await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('people_commerce',expect.objectContaining({p_action:'branding',p_data:expect.objectContaining({name:'Paid fictional brand'})})));
 });
 it('owner verification requires explicit bank confirmation and the exact amount',async()=>{
  mocks.orders=[{id:'order-a',name:'Fictional company',cycle:'lifetime',amount:29990,payment_reference:'SYNTHETIC-REF',updated_at:'2026-12-01T00:00:00Z'}];
  view(<OwnerPeoplePayments account="owner-a"/>);await screen.findByText('Fictional company · lifetime');
  const approve=screen.getByRole('button',{name:'Verify payment & activate company'});expect(approve).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Received amount for order-a'),'29990');expect(approve).toBeDisabled();
  await userEvent.click(screen.getByRole('checkbox'));expect(approve).toBeEnabled();
  await userEvent.click(approve);await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('people_payment_review',expect.objectContaining({p_action:'approve',p_data:expect.objectContaining({confirmed:true,received_amount:'29990'})})));
 });
});
