import type { PricingTier } from '../types';
/** INR quotations; billing cycles do not alter server entitlement IDs. */
export const PRICING_TIERS: PricingTier[] = [
 { id:'starter', name:'Atlas Sprout', description:'For one shop and its everyday sales.', monthly:499, annual:4990, additions:'Your daily essentials', scope:'One organization · one selected industry workspace', priceDisplay:'₹499', billingPeriod:'/ organization / month', features:['Product and customer records','Retail counter, sales orders and GST invoice records','Cash/UPI payment records and customer balances','Branded customer receipts and daily totals','Drawer reconciliation and supported report exports','Online browser access and installable PWA'] },
 { id:'professional', name:'Atlas Stride', description:'For teams that buy, receive and sell stock.', monthly:999, annual:9990, additions:'Everything in Sprout, plus', scope:'One organization · one selected industry workspace', priceDisplay:'₹999', billingPeriod:'/ organization / month', isFeatured:true, features:['Purchase orders and goods receiving','Supplier quote records and purchase-rate history','Review quotations affected by supplier price changes','Delivery discrepancy follow-up','Customer and counter receipts on one sheet','Industry-specific rollout reviewed during your demo'] },
 { id:'enterprise-network', name:'Atlas Summit', description:'For future coordination across branches.', monthly:1999, annual:19990, additions:'Proposed future scope', scope:'Planned · not available for activation', priceDisplay:'₹1,999', billingPeriod:'/ month · indicative future budget', features:['Planned branch transfers and approvals','Planned consolidated branch reporting','Location and team requirements assessed separately','Final scope and price require a separate quotation'] },
];
export const PLAN_COMPARISON = [
 ['Catalog, customers and stock history','Included','Included','Planned'],
 ['Sales, invoice records and collections','Included','Included','Planned'],
 ['Role-based workspace access','Included','Included','Planned'],
 ['Purchase orders and goods receiving','Not included','Included','Planned'],
 ['Supplier rates and affected-quote review','Not included','Included','Planned'],
 ['Branch transfers and consolidated reports','Not included','Not included','Planned'],
 ['Live GST filing, IRN or e-way bill registration','Not included','Not included','Not included'],
];
