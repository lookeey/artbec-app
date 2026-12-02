import test from 'node:test';
import assert from 'node:assert/strict';
import {profitabilityAdjustmentSchema,showLegacyHoursInFirstWeek,unifiedProfitabilityAdjustments,emptyProfitabilityAdjustment} from './profitability-adjustments.ts';

test('mostra as horas antigas na semana 1 de novembro sem duplicar o total',()=>{
 const parsed=profitabilityAdjustmentSchema.parse({
  id:'profitability-2026-11',version:1,period:'2026-11',customers:{},
  technicians:{nico:{visits:null,hours:38,revenueUnassigned:null,payrollCost:null,fuelCost:null,oilCost:null,maintenanceCost:null,otherCost:null}},
 });
 const migrated=showLegacyHoursInFirstWeek(parsed);
 assert.deepEqual(migrated.technicians.nico.weeklyHours,[38,null,null,null,null]);
 assert.equal(migrated.technicians.nico.hours,38);
 assert.equal(migrated.technicians.nico.weeklyHours.reduce<number>((sum,value)=>sum+(value??0),0),38);
 assert.deepEqual(parsed.technicians.nico.weeklyHours,[null,null,null,null,null]);
});

test('base única preserva ajustes de meses diferentes e usa o último valor informado',()=>{
 const person={visits:null,hours:null,revenueUnassigned:null,payrollCost:null,fuelCost:null,oilCost:null,maintenanceCost:null,otherCost:null};
 const november=profitabilityAdjustmentSchema.parse({...emptyProfitabilityAdjustment('2026-11'),version:3,technicians:{ana:{...person,otherCost:50000,hours:38}},customers:{cliente:{visits:4,hours:2,revenue:100000,technicianIds:['ana']}}});
 const december=profitabilityAdjustmentSchema.parse({...emptyProfitabilityAdjustment('2026-12'),version:1,technicians:{ana:{...person,fuelCost:10000},beto:{...person,otherCost:50000}},customers:{}});
 const row=(value:typeof november,date:string)=>({data:JSON.stringify(value),version:value.version,updated_at:date});
 const rows=[row(december,'2026-12-02'),row(november,'2026-11-30')],before=JSON.stringify(rows);
 const result=unifiedProfitabilityAdjustments(rows);
 assert.equal(result.id,'profitability-global');assert.equal(result.period,'global');assert.equal(result.version,0);
 assert.equal(result.technicians.ana.otherCost,50000);assert.equal(result.technicians.ana.fuelCost,10000);
 assert.deepEqual(result.technicians.ana.weeklyHours,[38,null,null,null,null]);
 assert.equal(result.technicians.beto.otherCost,50000);assert.equal(result.customers.cliente.revenue,100000);
 assert.equal(JSON.stringify(rows),before);
 const updated={...december,technicians:{ana:{...december.technicians.ana,otherCost:0}}};
 assert.equal(unifiedProfitabilityAdjustments([...rows,row(updated,'2026-12-03')]).technicians.ana.otherCost,0);
});

test('salvar a base única permite limpar um ajuste sem reativar o valor antigo',()=>{
 const person={visits:null,hours:null,revenueUnassigned:null,payrollCost:null,fuelCost:null,oilCost:null,maintenanceCost:null,otherCost:50000};
 const legacy=profitabilityAdjustmentSchema.parse({...emptyProfitabilityAdjustment('2026-11'),technicians:{ana:person}});
 const saved=profitabilityAdjustmentSchema.parse({...emptyProfitabilityAdjustment('global'),version:4,technicians:{ana:{...person,otherCost:null}}});
 const result=unifiedProfitabilityAdjustments([{data:JSON.stringify(legacy),version:1,updated_at:'2026-11-30'},{data:JSON.stringify(saved),version:4,updated_at:'2026-12-02'}]);
 assert.equal(result.version,4);assert.equal(result.technicians.ana.otherCost,null);
});

test('não altera horas semanais já informadas nem outras competências',()=>{
 const base=profitabilityAdjustmentSchema.parse({
  id:'profitability-2026-11',version:1,period:'2026-11',customers:{},
  technicians:{nico:{visits:null,hours:38,weeklyHours:[40,null,null,null,null],revenueUnassigned:null,payrollCost:null,fuelCost:null,oilCost:null,maintenanceCost:null,otherCost:null}},
 });
 assert.deepEqual(showLegacyHoursInFirstWeek(base).technicians.nico.weeklyHours,[40,null,null,null,null]);
 const october={...base,id:'profitability-2026-10',period:'2026-10'};
 assert.strictEqual(showLegacyHoursInFirstWeek(october),october);
});
