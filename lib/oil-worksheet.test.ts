import test from 'node:test';
import assert from 'node:assert/strict';
import {annotateOilMonitor,updateOilMonitor,type OilMonitor} from './oil-monitor.ts';
import {oilWorksheetRows} from './oil-worksheet.ts';

const monitor:OilMonitor={id:`oilMonitor-${crypto.randomUUID()}`,version:1,technician:'Vasco',plate:'FCC7G74',currentKm:59527,readingDate:'2026-10-27',oilKm:58912,oilDate:'2026-10-19',serviceKm:null,serviceDate:'',history:[],oilRequests:[]};

test('observação de férias preserva o KM, a referência de troca e o histórico anterior',()=>{
 const result=annotateOilMonitor(monitor,'2026-10-13','Férias','2026-10-13T12:00:00Z');
 assert.equal(result.currentKm,monitor.currentKm);assert.equal(result.readingDate,monitor.readingDate);
 assert.equal(result.oilKm,monitor.oilKm);assert.equal(result.oilDate,monitor.oilDate);
 assert.equal(monitor.history.length,0);
 const rows=oilWorksheetRows(result,[],'2026-10');
 assert.equal(rows.length,1);assert.equal(rows[0].notes,'Férias');assert.equal(rows[0].km,null);assert.equal(rows[0].amount,null);
 assert.equal(rows[0].technician,'Vasco');assert.equal(rows[0].plate,'FCC7G74');
 assert.equal(oilWorksheetRows(result,[],'2026-11').length,0);
});

test('observações não desaparecem depois de 200 leituras nem mudam de técnico ao editar referências',()=>{
 let m=annotateOilMonitor(monitor,'2026-10-13','Férias','2026-10-13T12:00:00Z');
 for(let index=0;index<205;index++)m=updateOilMonitor(m,'reading',m.currentKm+1,'2026-10-27',String(index));
 const rows=oilWorksheetRows({...m,technician:'Outro técnico',plate:'NEW1234'},[],'2026-10');
 const note=rows.find(row=>row.kind==='note');
 assert.equal(note?.notes,'Férias');assert.equal(note?.technician,'Vasco');assert.equal(note?.plate,'FCC7G74');
});

test('planilha usa o lançamento salvo e não duplica eventos do mesmo registro diário',()=>{
 const m={...monitor,history:[{date:'2026-10-27',km:59500,event:'reading' as const,at:'old',expenseId:'daily'},{date:'2026-10-27',km:59527,event:'reading' as const,at:'new',expenseId:'daily'}]};
 const expenses=[{id:'daily',date:'2026-10-27',plate:'FCC-7G74',technician:'Vasco',odometer:59527,entryType:'reading' as const,amount:null,notes:'Pediu para conferir'}];
 const rows=oilWorksheetRows(m,expenses,'2026-10');
 assert.equal(rows.length,1);assert.equal(rows[0].km,59527);assert.equal(rows[0].notes,'Pediu para conferir');
 assert.equal(expenses[0].amount,null);
});

test('pedir troca não é confundido com troca realizada e mantém a placa do pedido',()=>{
 const requested={...monitor,oilRequests:[{id:'request',date:'2026-10-13',at:'now',requestedBy:'Letícia',technician:'Vasco',plate:'FCC7G74'}]};
 const rows=oilWorksheetRows(requested,[],'2026-10');
 assert.equal(rows[0].kind,'request');assert.equal(rows[0].completedDate,undefined);assert.equal(rows[0].km,null);
 const changed=updateOilMonitor(requested,'oil',58912,'2026-10-19','now');
 const saved=oilWorksheetRows(changed,[],'2026-10');
 assert.equal(saved.find(row=>row.kind==='request')?.completedDate,'2026-10-19');
 assert.equal(saved.find(row=>row.kind==='oil')?.km,58912);
});

test('histórico mantém técnico do lançamento e não mistura placas',()=>{
 const rows=oilWorksheetRows(monitor,[{id:'old',date:'2026-10-06',plate:'FCC7G74',technician:'Kevin',odometer:58000,amount:null,notes:'Leitura antiga'},{id:'other',date:'2026-10-06',plate:'OTHER01',technician:'Vasco',odometer:100,amount:3500,notes:''}],'2026-10');
 assert.equal(rows.length,1);assert.equal(rows[0].technician,'Kevin');assert.equal(rows[0].plate,'FCC7G74');
});
