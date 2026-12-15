import {monitorSetup,type OilMonitor} from './oil-monitor.ts';
import type {OilDateLedger} from './oil-date-edit.ts';
import {oilWorksheetRows,type OilWorksheetRow} from './oil-worksheet.ts';

const plateKey=(value:string)=>value.replace(/[^a-z0-9]/gi,'').toUpperCase();
type Reference={date:string;km:number};
const latest=(items:Reference[])=>items.sort((a,b)=>b.date.localeCompare(a.date)||b.km-a.km)[0];

export function deleteOilEntry(previous:OilMonitor,row:OilWorksheetRow,entries:OilDateLedger[]){
 const next=structuredClone(previous),ledger=entries.find(item=>item.id===row.id&&plateKey(item.plate)===plateKey(previous.plate));
 if(row.kind==='note'&&row.id.startsWith('note-')){
  const count=next.annotations?.length??0;next.annotations=next.annotations?.filter(item=>`note-${item.id}`!==row.id);
  if(next.annotations?.length===count)throw Error('Observação não encontrada.');
  return {monitor:next,deleted:[],changed:[]};
 }
 if(row.kind==='request'){
  const count=next.oilRequests?.length??0;next.oilRequests=next.oilRequests?.filter(item=>`request-${item.id}`!==row.id);
  if(next.oilRequests?.length===count)throw Error('Pedido não encontrado.');
  return {monitor:next,deleted:[],changed:[]};
 }
 const before=next.history.length;
 next.history=next.history.filter(event=>ledger?event.expenseId!==ledger.id:event.at!==row.historyAt||event.date!==row.date||event.event!==row.kind);
 if(!ledger&&next.history.length===before)throw Error('Registro não encontrado.');
 const remaining=entries.filter(item=>item.id!==ledger?.id&&plateKey(item.plate)===plateKey(previous.plate));
 const changed:OilDateLedger[]=[];
 if(ledger&&next.ledgerDateOverrides?.[row.date]===ledger.id)delete next.ledgerDateOverrides[row.date];
 if(ledger&&next.lastOilExpenseId===ledger.id)delete next.lastOilExpenseId;
 if(row.kind==='oil'&&next.oilDate===row.date&&next.oilKm===row.km){
  const candidates:Reference[]=[...next.history.filter(event=>event.event==='oil'&&event.date<=row.date).map(event=>({date:event.date,km:event.km})),...remaining.filter(item=>(item.entryType==='oil'||item.entryType!=='reading'&&item.amount!==null)&&item.odometer!==null&&item.date<=row.date).map(item=>({date:item.date,km:item.odometer!}))];
  if(previous.importReference&&previous.importReference.oilDate<=row.date)candidates.push({date:previous.importReference.oilDate,km:previous.importReference.oilKm});
  const reference=latest(candidates);if(!reference)throw Error('Não há troca anterior para recalcular o alerta. Ajuste a referência da moto antes de excluir esta troca.');
  next.oilDate=reference.date;next.oilKm=reference.km;
  for(const item of remaining)if(item.lastChange===row.date)changed.push({...item,lastChange:reference.date,version:item.version+1});
 }
 if(row.kind==='oil')for(const request of next.oilRequests??[])if(request.completedDate===row.date)delete request.completedDate;
 if(row.kind==='service'&&next.serviceDate===row.date&&next.serviceKm===row.km){
  const reference=latest(next.history.filter(event=>event.event==='service'&&event.date<=row.date).map(event=>({date:event.date,km:event.km})));
  next.serviceKm=reference?.km??null;next.serviceDate=reference?.date??'';
 }
 if(row.km!==null&&next.currentKm===row.km&&next.readingDate===row.date){
  const references:Reference[]=[...next.history.filter(event=>event.event!=='note').map(event=>({date:event.date,km:event.km})),...remaining.filter(item=>item.odometer!==null).map(item=>({date:item.date,km:item.odometer!}))];
  if(previous.importReference)references.push({date:previous.importReference.readingDate,km:previous.importReference.currentKm});
  const reference=latest(references)??{date:next.oilDate,km:next.oilKm};next.currentKm=Math.max(reference.km,next.oilKm);next.readingDate=reference.date<next.oilDate?next.oilDate:reference.date;
 }
 if(!monitorSetup.safeParse(next).success)throw Error('A exclusão deixaria as referências da moto inconsistentes. Ajuste as referências antes de tentar novamente.');
 return {monitor:next,deleted:ledger?[ledger]:[],changed};
}

export function findOilEntry(monitor:OilMonitor,entries:OilDateLedger[],id:string){return oilWorksheetRows(monitor,entries).find(item=>item.id===id)}
