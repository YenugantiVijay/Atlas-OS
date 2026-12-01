import {render,screen,cleanup,waitFor} from '@testing-library/react';import userEvent from '@testing-library/user-event';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {MemoryRouter} from 'react-router-dom';import {beforeEach,describe,expect,it,vi} from 'vitest';
import RetailTradePage from './RetailTradePage';import {retailService,RetailUnconfirmedError,csvValue} from './retail.service';import {getBusinessDate} from '@/lib/dates';
const state=vi.hoisted(()=>({tool:'pharmacy',role:'owner'}));
vi.mock('@/features/organizations/OrgContext',()=>({useOrg:()=>({currentOrg:{id:'org-a'},currentUser:{id:'user-a'},currentRole:state.role,isMockAuth:false,canWriteOperations:true})}));
vi.mock('@/hooks/useIndustryTool',()=>({useIndustryTool:()=>({id:state.tool})}));
vi.mock('@/services/customers.service',()=>({customersService:{getCustomersPaginated:vi.fn().mockResolvedValue({data:[{id:'customer-a',name:'Test customer'}],total:1})}}));
vi.mock('./retail.service',async original=>({...await original<typeof import('./retail.service')>(),retailService:{products:vi.fn(),saveProfile:vi.fn(),issue:vi.fn(),resolve:vi.fn(),resolveReturn:vi.fn(),register:vi.fn(),returnRequest:vi.fn()}}));
const profile={batch:'BATCH-A',expiry:'2030-12-31',mrp_paise:12000,manufacturer:'Test manufacturer',barcode:'12345678',pack_quantity:1,medicine_name:'Test medicine',strength:'As labelled',form:'Pack',schedule:'H1',storage:'As labelled',perishable:true,blocked:false,block_reason:''};
const product={id:'product-a',name:'Test stock',sku:'TEST-A',uom:'Kg',price:100,tax_rate:0,stock:10,revision:1,profile};
const result={id:'invoice-a',invoice_number:'INV-TEST-1',total_amount:100,items:[]};
const storedValues=()=>Array.from({length:localStorage.length},(_,index)=>localStorage.getItem(localStorage.key(index)!)).join(' ');
function open(){return render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><RetailTradePage/></QueryClientProvider></MemoryRouter>);}
describe('Pharmacy and Grocery supply workflows',()=>{
 beforeEach(()=>{vi.clearAllMocks();localStorage.clear();state.tool='pharmacy';state.role='owner';vi.mocked(retailService.products).mockResolvedValue({tool:'pharmacy',rows:[product],count:1,today:getBusinessDate()});vi.mocked(retailService.register).mockResolvedValue({rows:[],count:0,returns:[],return_count:0});vi.mocked(retailService.issue).mockResolvedValue(result);});
 it('keeps patient details out of persistent storage and resolves a lost response after remount without another invoice',async()=>{
  vi.mocked(retailService.issue).mockRejectedValueOnce(new RetailUnconfirmedError('Connection lost'));vi.mocked(retailService.resolve).mockResolvedValue({state:'completed',invoice:result});const user=userEvent.setup();open();await user.click(screen.getByRole('button',{name:'Retail / wholesale billing'}));await user.selectOptions(await screen.findByLabelText('Supply customer',{exact:false}),'customer-a');await user.click(await screen.findByRole('button',{name:'Add to supply'}));
  for(const [label,value] of [['Seller drug licence reference','LIC-TEST'],['Dispensing pharmacist name','Private pharmacist'],['Pharmacist registration reference','REG-TEST'],['Patient name','Private patient'],['Patient address','Private home address'],['Prescriber name','Private prescriber'],['Prescriber address','Private clinic'],['Prescription reference','RX-PRIVATE'],['Prescription date',getBusinessDate()]])await user.type(screen.getByLabelText(label,{exact:false}),value);
  await user.click(screen.getByRole('checkbox'));await user.click(screen.getByRole('button',{name:'Issue reviewed invoice'}));await screen.findByText('Connection lost');expect(screen.getByLabelText('Supply customer',{exact:false})).toBeDisabled();const saved=storedValues();expect(saved).not.toContain('Private');expect(saved).not.toContain('RX-PRIVATE');expect(saved).toMatch(/[0-9a-f]{8}-/);
  cleanup();open();expect(retailService.issue).toHaveBeenCalledTimes(1);await user.click(screen.getByRole('button',{name:'Check status / cancel if unsaved'}));expect(await screen.findByText(/INV-TEST-1/)).toBeVisible();expect(retailService.issue).toHaveBeenCalledTimes(1);expect(localStorage.length).toBe(0);
 });
 it('previews grocery weights exactly and sends a wholesale invoice with the configured base-unit quantity',async()=>{
  state.tool='grocery';vi.mocked(retailService.products).mockResolvedValue({tool:'grocery',rows:[{...product,tax_rate:5,profile:{...profile,schedule:null}}],count:1,today:getBusinessDate()});const user=userEvent.setup();open();await user.click(screen.getByRole('button',{name:'Retail / wholesale billing'}));await user.selectOptions(await screen.findByLabelText('Supply customer',{exact:false}),'customer-a');await user.selectOptions(screen.getByLabelText('Supply type',{exact:false}),'wholesale');await user.click(await screen.findByRole('button',{name:'Add to supply'}));await user.clear(screen.getByLabelText('Quantity in Kg for TEST-A',{exact:false}));await user.type(screen.getByLabelText('Quantity in Kg for TEST-A',{exact:false}),'0.125');expect(screen.getByText(/Preview total/)).toHaveTextContent('13.13');expect(screen.queryByLabelText('Patient name')).toBeNull();await user.click(screen.getByRole('checkbox'));await user.click(screen.getByRole('button',{name:'Issue reviewed invoice'}));await waitFor(()=>expect(retailService.issue).toHaveBeenCalled());const sale=vi.mocked(retailService.issue).mock.calls[0][2];expect(sale.items[0].quantity).toBe(.125);expect(sale.review.mode).toBe('wholesale');
 });
 it('recovers an unconfirmed return after remount while keeping the reason out of browser storage',async()=>{
  vi.mocked(retailService.returnRequest).mockRejectedValueOnce(new Error('Unconfirmed return'));vi.mocked(retailService.resolveReturn).mockResolvedValue({state:'completed',request_id:'return-a',credit_paise:10000,cancelled:false});const user=userEvent.setup();open();await user.click(screen.getByRole('button',{name:'Return review'}));await user.type(screen.getByLabelText('Original invoice ID',{exact:false}),'invoice-a');await user.type(screen.getByLabelText('Returned product ID',{exact:false}),'product-a');await user.type(screen.getByLabelText('Requested return quantity',{exact:false}),'1');await user.type(screen.getByLabelText('Return reason',{exact:false}),'Private reason for returned stock');await user.click(screen.getByRole('button',{name:'Save return request for review'}));await screen.findByText('Unconfirmed return');expect(storedValues()).not.toContain('Private reason');expect(screen.getByLabelText('Original invoice ID',{exact:false})).toBeDisabled();cleanup();open();await user.click(screen.getByRole('button',{name:'Check return status / cancel if unsaved'}));expect(retailService.returnRequest).toHaveBeenCalledTimes(1);expect(localStorage.length).toBe(0);
 });
 it('keeps financial and prescription registers hidden from sales staff',async()=>{state.role='sales';open();await screen.findByText('Test stock');expect(screen.queryByRole('button',{name:'Retail / wholesale billing'})).toBeNull();expect(screen.queryByRole('button',{name:'Supply register'})).toBeNull();expect(screen.queryByRole('button',{name:'Edit batch / pack'})).toBeNull();expect(retailService.register).not.toHaveBeenCalled();});
 it('escapes CSV formulas and quoted values in the authorized supply export',()=>{expect(csvValue(' =SUM(A1)')).toBe('"\' =SUM(A1)"');expect(csvValue('a"b')).toBe('"a""b"');});
 it('shows flower-specific freshness controls and forces perishable profiles',async()=>{
  state.tool='flowers';vi.mocked(retailService.products).mockResolvedValue({tool:'flowers',rows:[{...product,profile:null}],count:1,today:getBusinessDate()});
  const user=userEvent.setup();open();expect(await screen.findByRole('heading',{name:'Flower Business Retail & Distribution'})).toBeVisible();
  expect(screen.queryByRole('link',{name:'Retail Counter'})).toBeNull();
  await user.click(await screen.findByRole('button',{name:'Edit batch / pack'}));
  await user.type(screen.getByLabelText('Flower lot reference',{exact:false}),'ROSE-LOT-A');
  await user.type(screen.getByLabelText('Do not sell on or after',{exact:false}),'2030-12-31');
  expect(screen.getByRole('checkbox',{name:'Expiry-controlled / perishable'})).toBeChecked();
  expect(screen.getByRole('checkbox',{name:'Expiry-controlled / perishable'})).toBeDisabled();
  await user.click(screen.getByRole('button',{name:'Save product profile'}));
  await waitFor(()=>expect(retailService.saveProfile).toHaveBeenCalled());
  expect(vi.mocked(retailService.saveProfile).mock.calls[0][2]).toMatchObject({batch:'ROSE-LOT-A',expiry:'2030-12-31',perishable:true});
 });
 it('prevents adding flower lots at their cutoff or under quarantine',async()=>{
  state.tool='flowers';vi.mocked(retailService.products).mockResolvedValue({tool:'flowers',rows:[{...product,profile:{...profile,schedule:null,expiry:getBusinessDate()}}],count:1,today:getBusinessDate()});
  const user=userEvent.setup();open();await user.click(screen.getByRole('button',{name:'Retail / wholesale billing'}));
  expect(await screen.findByRole('button',{name:'Add to supply'})).toBeDisabled();
 });

 it('records a nursery plant profile without forcing expiry or perishable control',async()=>{
  state.tool='nursery';vi.mocked(retailService.products).mockResolvedValue({tool:'nursery',rows:[{...product,profile:null}],count:1,today:getBusinessDate()});
  const user=userEvent.setup();open();expect(await screen.findByRole('heading',{name:'Plant Nursery & Garden Centre Retail & Distribution'})).toBeVisible();
  await user.click(await screen.findByRole('button',{name:'Edit batch / pack'}));
  expect(screen.getByLabelText('Expiry date',{exact:false})).not.toBeRequired();
  expect(screen.getByRole('checkbox',{name:'Expiry-controlled / perishable'})).not.toBeChecked();
  await user.type(screen.getByLabelText('Species / common plant name',{exact:false}),'Rose');
  await user.type(screen.getByLabelText('Pot size / container specification',{exact:false}),'6 inch');
  await user.selectOptions(screen.getByLabelText('Manual growth stage',{exact:false}),'ready');
  await user.click(screen.getByRole('button',{name:'Save product profile'}));await waitFor(()=>expect(retailService.saveProfile).toHaveBeenCalled());
  expect(vi.mocked(retailService.saveProfile).mock.calls[0][2]).toMatchObject({stock_kind:'plant',botanical_name:'Rose',pot_size:'6 inch',growth_stage:'ready',expiry:null,perishable:false});
 });

});
