import {z} from 'zod';

export const profitabilityPeriodSchema=z.union([z.literal('global'),z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)]);
const period=profitabilityPeriodSchema;
const cents=z.number().int().min(0).max(99999999900).nullable();
const count=z.number().int().min(0).max(100000).nullable();
const hours=z.number().min(0).max(10000).nullable();
export const profitabilityAdjustmentSchema=z.object({
 id:z.string().regex(/^profitability-(global|\d{4}-(0[1-9]|1[0-2]))$/),version:z.number().int().min(0),period,
 technicians:z.record(z.string().max(100),z.object({visits:count,hours,weeklyHours:z.array(hours).length(5).default([null,null,null,null,null]),excludedBillingEntryIds:z.array(z.string().max(120)).max(500).default([]),billingAmountOverrides:z.record(z.string().max(120),z.number().int().min(0).max(99999999900)).default({}),revenueUnassigned:cents,payrollCost:cents,fuelCost:cents,oilCost:cents,maintenanceCost:cents,otherCost:cents})),
 customers:z.record(z.string().max(500),z.object({visits:count,hours,revenue:cents,technicianIds:z.array(z.string().max(100)).max(50).default([])})),
}).strict();
export type ProfitabilityAdjustment=z.infer<typeof profitabilityAdjustmentSchema>;
export type TechnicianAdjustment=ProfitabilityAdjustment['technicians'][string];
export type CustomerAdjustment=ProfitabilityAdjustment['customers'][string];
export const emptyProfitabilityAdjustment=(period:string):ProfitabilityAdjustment=>({id:`profitability-${period}`,version:0,period,technicians:{},customers:{}});
export function showLegacyHoursInFirstWeek(adjustments:ProfitabilityAdjustment):ProfitabilityAdjustment{
 if(adjustments.period!=='2026-11')return adjustments;
 return {...adjustments,technicians:Object.fromEntries(Object.entries(adjustments.technicians).map(([id,person])=>[
  id,person.hours!==null&&person.weeklyHours.every(value=>value===null)?{...person,weeklyHours:[person.hours,null,null,null,null]}:person,
 ]))};
}
export const profitabilityCustomerKey=(name:string)=>`client:${name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,' ').trim()}`;

// Existing monthly records remain untouched. The first unified save creates a
// separate snapshot; later edits (including clearing a value) are authoritative.
export function unifiedProfitabilityAdjustments(rows:{data:string;version:number;updated_at:string}[]):ProfitabilityAdjustment{
 const records=rows.map(row=>({row,parsed:profitabilityAdjustmentSchema.safeParse({...JSON.parse(row.data),version:row.version})})).flatMap(({row,parsed})=>parsed.success?[{...row,value:showLegacyHoursInFirstWeek(parsed.data)}]:[]);
 const global=records.find(record=>record.value.id==='profitability-global');
 if(global)return global.value;
 const merged=emptyProfitabilityAdjustment('global');
 for(const {value} of records.sort((a,b)=>a.updated_at.localeCompare(b.updated_at)||a.value.period.localeCompare(b.value.period))){
  for(const group of ['technicians','customers'] as const){
   for(const [id,fields] of Object.entries(value[group])){
    const current:Record<string,unknown>={...merged[group][id]};
    for(const [field,value] of Object.entries(fields)){
     if(value===null){if(!(field in current))current[field]=null;continue}
     if(Array.isArray(value)&&!value.some(item=>item!==null)){if(!(field in current))current[field]=value;continue}
     if(field==='billingAmountOverrides')current[field]={...(current[field] as object??{}),...value};
     else current[field]=value;
    }
    Object.assign(merged[group],{[id]:current});
   }
  }
 }
 return profitabilityAdjustmentSchema.parse(merged);
}
