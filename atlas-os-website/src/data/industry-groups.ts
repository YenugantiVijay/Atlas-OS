import {INDUSTRY_TOOLS,type IndustryToolId} from '../../../src/lib/industry-tools';

// Presentation directory only; every tool retains its own product and access rules.
export const INDUSTRY_GROUPS:ReadonlyArray<{id:string;label:string;description:string;tools:readonly IndustryToolId[]}>= [
 {id:'industry-solutions',label:'Industry solutions',description:'Choose the Atlas OS tool that matches your business, school or company workforce.',tools:Object.keys(INDUSTRY_TOOLS) as IndustryToolId[]},
];
