import type {IndustryToolId} from '../../../src/lib/industry-tools';

// Display groups only. Product identifiers and subscription bindings stay separate.
export const INDUSTRY_GROUPS:ReadonlyArray<{id:string;label:string;description:string;tools:readonly IndustryToolId[]}>= [
 {id:'electrical-electronics',label:'Electrical & Electronics',description:'Choose electrical distribution or electronics wholesale for your line of trade.',tools:['electrical','electronics']},
 {id:'other-tools',label:'Other industry tools',description:'Each tool below remains a separate industry choice.',tools:['hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution','school']},
];
