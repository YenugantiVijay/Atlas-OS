import {z} from 'zod';
import {getSupabaseClient} from '@/lib/supabase';
import {portalStorageKey} from '@/lib/portal-entry';
import {storage} from '@/lib/storage';
import {getBusinessDate} from '@/lib/dates';
const profileSchema=z.object({batch:z.string(),expiry:z.string().nullable(),mrp_paise:z.number().int().nonnegative().nullable(),manufacturer:z.string(),barcode:z.string(),pack_quantity:z.number().positive(),medicine_name:z.string(),strength:z.string(),form:z.string(),schedule:z.string().nullable(),storage:z.string(),perishable:z.boolean(),blocked:z.boolean(),block_reason:z.string(),stock_kind:z.string().optional(),botanical_name:z.string().optional(),variety:z.string().optional(),pot_size:z.string().optional(),growth_stage:z.string().optional(),care_notes:z.string().optional()});
export type RetailProfile=z.infer<typeof profileSchema>;
const productSchema=z.object({id:z.string(),name:z.string(),sku:z.string(),uom:z.string(),price:z.number().nonnegative(),tax_rate:z.number().nonnegative(),stock:z.number(),revision:z.number().int().nonnegative(),profile:profileSchema.nullable()});
export type RetailProduct=z.infer<typeof productSchema>;
const catalogueSchema=z.object({tool:z.enum(['pharmacy','grocery','flowers','nursery']),rows:z.array(productSchema),count:z.number().int().nonnegative(),today:z.string()});
export interface RetailReview {mode:'retail'|'wholesale';reviewed:boolean;[key:string]:string|boolean}
export interface RetailItem {productId:string;quantity:number;unitPrice:number;discountPercent:number;taxRate:number}
export interface RetailSale {customer:string;items:RetailItem[];review:RetailReview;day:string;due:string}
export interface RetailInvoice {id:string;invoice_number:string;total_amount:number;items:Array<Record<string,unknown>>}
export interface SupplyRecord {request_id:string;invoice_id:string;invoice_number:string;day:string;review:RetailReview;snapshots:Array<{product_id:string;profile:RetailProfile}>;invoice:RetailInvoice;customer_name:string;customer_address:string|null;recorded_at:string}
export class RetailUnconfirmedError extends Error {}
async function rpc(name:string,args:Record<string,unknown>){const {data,error}=await getSupabaseClient().rpc(name,args);if(error)throw new Error(error.code==='PGRST202'?'The retail/flower workspace database update is not installed.':error.message);return data;}
const demoKey=(org:string)=>portalStorageKey('retail-profiles:'+org);
export const retailService={
 async products(org:string,tool:'pharmacy'|'grocery'|'flowers'|'nursery',search:string,offset:number,demo:boolean){
  if(!demo)return catalogueSchema.parse(await rpc('retail_products',{p_org:org,p_search:search,p_offset:offset}));
  const all=await storage.getProducts(org);const profiles=JSON.parse(localStorage.getItem(demoKey(org))||'{}');const matches=all.filter(p=>[p.name,p.sku,profiles[p.id]?.profile?.barcode,profiles[p.id]?.profile?.batch,profiles[p.id]?.profile?.medicine_name].some(value=>String(value??'').toLowerCase().includes(search.toLowerCase())));return catalogueSchema.parse({tool,today:getBusinessDate(),count:matches.length,rows:matches.slice(offset,offset+25).map(p=>({id:p.id,name:p.name,sku:p.sku,uom:p.uom,price:p.sellingPrice,tax_rate:p.taxRate,stock:p.currentStock??0,revision:profiles[p.id]?.revision??0,profile:profiles[p.id]?.profile??null}))});
 },
 async saveProfile(org:string,product:RetailProduct,profile:RetailProfile,demo:boolean){
  profileSchema.parse(profile);if(!demo)return rpc('save_retail_product',{p_org:org,p_product:product.id,p_revision:product.revision,p_data:profile});
  const profiles=JSON.parse(localStorage.getItem(demoKey(org))||'{}');profiles[product.id]={revision:product.revision+1,profile};localStorage.setItem(demoKey(org),JSON.stringify(profiles));return profiles[product.id];
 },
 async issue(org:string,key:string,sale:RetailSale):Promise<RetailInvoice>{
  const {data,error}=await getSupabaseClient().rpc('retail_issue_invoice',{p_org:org,p_key:key,p_customer:sale.customer,p_items:sale.items,p_review:sale.review,p_day:sale.day,p_due:sale.due});
  if(error){if(['22023','23514','42501','40001'].includes(error.code))throw new Error(error.message);throw new RetailUnconfirmedError('Supply not confirmed. Keep this request and check its status before entering another.');}
  try{return z.object({id:z.string(),invoice_number:z.string(),total_amount:z.number(),items:z.array(z.record(z.string(),z.unknown()))}).parse(data);}catch{throw new RetailUnconfirmedError('The invoice response was incomplete. Check this request before entering another.');}
 },
 async resolve(org:string,key:string){return rpc('retail_resolve_invoice',{p_org:org,p_key:key});},
 async resolveReturn(org:string,key:string){return rpc('retail_resolve_return',{p_org:org,p_key:key});},
 async register(org:string,offset:number){return await rpc('retail_register',{p_org:org,p_offset:offset}) as {rows:SupplyRecord[];count:number;return_count:number;returns:Array<{request_id:string;invoice_number:string;product:string;quantity:number;credit_paise:number;reason:string;cancelled:boolean;recorded_at:string}>};},
 async returnRequest(org:string,key:string,invoice:string,product:string,quantity:number,reason:string,cancel=false){return rpc('retail_return',{p_org:org,p_key:key,p_invoice:cancel?null:invoice,p_product:cancel?null:product,p_quantity:quantity,p_reason:reason,p_cancel:cancel}) as Promise<{request_id:string;credit_paise:number;cancelled:boolean}>;},
};
export function csvValue(value:unknown){let text=String(value??'');if(/^[\s]*[=+\-@]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}
export function downloadRegister(rows:SupplyRecord[]){
 const header=['invoice','date','mode','customer','product','batch','expiry','quantity','line_total','seller_licence','buyer_licence','patient','patient_address','prescriber','prescriber_address','prescription_reference','prescription_date','pharmacist','pharmacist_registration'];
 const values=rows.flatMap(row=>row.invoice.items.map(item=>{const snapshot=row.snapshots.find(s=>s.product_id===item.product_id);return [row.invoice_number,row.day,row.review.mode,row.customer_name,item.product_name,snapshot?.profile.batch,snapshot?.profile.expiry,item.quantity,item.line_total,row.review.seller_license,row.review.buyer_license,row.review.patient_name,row.review.patient_address,row.review.prescriber_name,row.review.prescriber_address,row.review.prescription_reference,row.review.prescription_date,row.review.pharmacist_name,row.review.pharmacist_registration];}));
 const url=URL.createObjectURL(new Blob(['\ufeff'+[header,...values].map(row=>row.map(csvValue).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='Atlas-Supply-Register-Current-Page.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
