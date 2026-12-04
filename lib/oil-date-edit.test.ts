import test from 'node:test';
import assert from 'node:assert/strict';
import {correctOilDate,type OilDateLedger} from './oil-date-edit.ts';
import {oilWorksheetRows} from './oil-worksheet.ts';
import type {OilMonitor} from './oil-monitor.ts';

const monitor:OilMonitor={id:`oilMonitor-${crypto.randomUUID()}`,version:3,technician:'Vasco',plate:'ABC1234',currentKm:60000,readingDate:'2026-12-04',oilKm:59000,oilDate:'2026-11-25',serviceKm:null,serviceDate:'',lastOilExpenseId:'change',history:[{at:'change',date:'2026-11-25',km:59000,event:'oil',expenseId:'change'},{at:'reading',date:'2026-12-04',km:60000,event:'reading',expenseId:'reading'}],oilRequests:[{id:'request',date:'2026-11-24',at:'request',requestedBy:'Letícia',technician:'Vasco',plate:'ABC1234',completedDate:'2026-11-25'}],annotations:[{id:'note',date:'2026-11-30',notes:'Férias',at:'note',technician:'Vasco',plate:'ABC1234'}]};
const entries:OilDateLedger[]=[{id:'change',version:1,date:'2026-11-25',plate:'ABC1234',technician:'Vasco',odometer:59000,entryType:'oil',amount:4200,notes:'Trocado no Wellington',lastChange:'2026-11-25'},{id:'reading',version:2,date:'2026-12-04',plate:'ABC1234',technician:'Vasco',odometer:60000,entryType:'reading',amount:null,notes:'Leitura',lastChange:'2026-11-25'}];
const row=(id:string)=>oilWorksheetRows(monitor,entries).find(item=>item.id===id)!;

test('corrige a leitura mantendo ID, KM, valor e histórico sem duplicação',()=>{
 const before=JSON.stringify({monitor,entries}),result=correctOilDate(monitor,row('reading'),'2026-12-03',entries);
 assert.equal(result.monitor.readingDate,'2026-12-03');assert.equal(result.monitor.currentKm,60000);
 assert.equal(result.expenses.length,1);assert.equal(result.expenses[0].id,'reading');assert.equal(result.expenses[0].date,'2026-12-03');assert.equal(result.expenses[0].amount,null);
 assert.equal(result.monitor.history.find(event=>event.expenseId==='reading')?.date,'2026-12-03');
 assert.equal(result.monitor.ledgerDateOverrides?.['2026-12-03'],'reading');
 assert.equal(JSON.stringify({monitor,entries}),before);
});

test('corrige a troca e suas referências mantendo o gasto e o pedido concluído',()=>{
 const result=correctOilDate(monitor,row('change'),'2026-11-26',entries);
 assert.equal(result.monitor.oilDate,'2026-11-26');assert.equal(result.monitor.oilKm,59000);assert.equal(result.monitor.currentKm,60000);
 assert.equal(result.monitor.oilRequests?.[0].completedDate,'2026-11-26');assert.equal(result.monitor.lastOilExpenseId,'change');
 assert.equal(result.expenses.find(item=>item.id==='change')?.amount,4200);
 assert.equal(result.expenses.find(item=>item.id==='reading')?.lastChange,'2026-11-26');
 assert.equal(result.expenses.find(item=>item.id==='reading')?.date,'2026-12-04');
 assert.equal(result.expenses.find(item=>item.id==='change')?.notes,'Trocado no Wellington');
});

test('observação muda de mês sem mexer no hodômetro ou nos gastos',()=>{
 const result=correctOilDate(monitor,row('note-note'),'2026-12-01',entries);
 assert.equal(result.monitor.annotations?.[0].date,'2026-12-01');assert.equal(result.monitor.annotations?.[0].notes,'Férias');
 assert.equal(result.monitor.readingDate,monitor.readingDate);assert.equal(result.expenses.length,0);
 assert.equal(oilWorksheetRows(result.monitor,entries,'2026-11').some(item=>item.id==='note-note'),false);
 assert.equal(oilWorksheetRows(result.monitor,entries,'2026-12').filter(item=>item.id==='note-note').length,1);
});

test('corrige o pedido, mas rejeita pedido depois da conclusão ou troca antes do pedido',()=>{
 const result=correctOilDate(monitor,row('request-request'),'2026-11-23',entries);
 assert.equal(result.monitor.oilRequests?.[0].date,'2026-11-23');assert.equal(result.monitor.oilRequests?.[0].completedDate,'2026-11-25');
 assert.throws(()=>correctOilDate(monitor,row('request-request'),'2026-11-26',entries),/depois/);
 assert.throws(()=>correctOilDate(monitor,row('change'),'2026-11-23',entries),/antes do pedido/);
});

test('não junta lançamentos em datas ocupadas nem troca a ordem do KM',()=>{
 const extra={...entries[1],id:'another',date:'2026-12-01',odometer:59500};
 assert.throws(()=>correctOilDate(monitor,row('reading'),'2026-12-01',[...entries,extra]),/Já existe/);
 assert.throws(()=>correctOilDate(monitor,row('reading'),'2026-11-30',[...entries,extra]),/fora de ordem/);
});
