import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteOilEntry,findOilEntry} from './oil-entry-delete.ts';
import type {OilMonitor} from './oil-monitor.ts';
import type {OilDateLedger} from './oil-date-edit.ts';

const monitor:OilMonitor={id:`oilMonitor-${crypto.randomUUID()}`,version:4,technician:'Genilson',plate:'GDM8147',currentKm:222520,readingDate:'2026-12-09',oilKm:222520,oilDate:'2026-12-09',serviceKm:null,serviceDate:'',history:[{date:'2026-12-04',km:179896,event:'reading',at:'a',expenseId:'oil-reading'},{date:'2026-12-09',km:222520,event:'oil',at:'b',expenseId:'oil-change',amount:4200}],oilRequests:[{id:'request-old',date:'2026-12-04',at:'a',requestedBy:'Marilene',technician:'Genilson',plate:'GDM8147',completedDate:'2026-12-09'},{id:'request-new',date:'2026-12-14',at:'c',requestedBy:'Marilene',technician:'Genilson',plate:'GDM8147'}],importReference:{source:'planilha',oilRow:1,oilReadingDate:'2026-10-20',currentReadingDate:'2026-10-20',approximate:true,oilKm:178000,oilDate:'2026-10-20',currentKm:179000,readingDate:'2026-10-20'}};
const entries:OilDateLedger[]=[{id:'oil-reading',version:1,date:'2026-12-04',plate:'GDM8147',technician:'Genilson',odometer:179896,entryType:'reading',amount:null,notes:'Leitura semanal',lastChange:'2026-10-20'},{id:'oil-change',version:1,date:'2026-12-09',plate:'GDM8147',technician:'Genilson',odometer:222520,entryType:'oil',amount:4200,notes:'Troca registrada',lastChange:'2026-12-09'}];

test('excluir a troca de 09/12 remove o gasto, restaura KM e óleo anteriores e reabre pedido concluído',()=>{
 const row=findOilEntry(monitor,entries,'oil-change')!,result=deleteOilEntry(monitor,row,entries);
 assert.deepEqual(result.deleted.map(item=>item.id),['oil-change']);
 assert.equal(result.monitor.currentKm,179896);
 assert.equal(result.monitor.readingDate,'2026-12-04');
 assert.equal(result.monitor.oilKm,178000);
 assert.equal(result.monitor.oilDate,'2026-10-20');
 assert.equal(result.monitor.oilRequests?.[0].completedDate,undefined);
 assert.equal(result.monitor.oilRequests?.[1].date,'2026-12-14');
 assert.equal(monitor.currentKm,222520);
});

test('excluir leitura ou pedido não remove a troca de óleo',()=>{
 const reading=deleteOilEntry(monitor,findOilEntry(monitor,entries,'oil-reading')!,entries);
 assert.deepEqual(reading.deleted.map(item=>item.id),['oil-reading']);
 assert.equal(reading.monitor.oilKm,222520);
 const request=deleteOilEntry(monitor,findOilEntry(monitor,entries,'request-request-new')!,entries);
 assert.deepEqual(request.deleted,[]);
 assert.equal(request.monitor.oilRequests?.length,1);
 assert.equal(request.monitor.currentKm,222520);
});
