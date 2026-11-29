import type {IndustryToolId} from '../../../src/lib/industry-tools';

// Display groups only. Product identifiers and subscription bindings stay separate.
export const INDUSTRY_GROUPS:ReadonlyArray<{id:string;label:string;description:string;tools:readonly IndustryToolId[]}>= [
 {id:'wholesale-distribution',label:'Wholesale & Distribution',description:'Trade stock, customer orders, goods receipts and collections.',tools:['electrical','electronics','hardware','agricultural-inputs','ice-cream-distribution']},
 {id:'shops-counters',label:'Shops, Counters & Online Sales',description:'Everyday selling, stall operations and online order records.',tools:['retail-wholesale','small-business','ecommerce','ice-cream-stalls']},
 {id:'services',label:'Print & Service Businesses',description:'Quotes, artwork approval and job stages.',tools:['banner-print-studio']},
 {id:'education',label:'Schools & Education',description:'School administration, attendance and fee records.',tools:['school']},
];
