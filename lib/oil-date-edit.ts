import {monitorSetup,type OilMonitor} from './oil-monitor.ts';
import {oilWorksheetRows,type OilWorksheetRow} from './oil-worksheet.ts';

export type OilDateLedger={id:string;version:number;date:string;plate:string;technician:string;odometer:number|null;entryType?:'reading'|'oil';amount:number|null;notes:string;lastChange:string;[key:string]:unknown};
const plateKey=(value:string)=>value.replace(/[^a-z0-9]/gi,'').toUpperCase();

export function correctOilDate(previous:OilMonitor,row:OilWorksheetRow,date:string,entries:OilDateLedger[]){
 const next=structuredClone(previous),changed:OilDateLedger[]=[];
 if(date===row.date)return {monitor:next,expenses:changed};
 if(row.kind==='request'){
  const request=next.oilRequests?.find(item=>`request-${item.id}`===row.id);
  if(!request)throw Error('Pedido não encontrado. Recarregue o controle.');
  if(request.completedDate&&date>request.completedDate)throw Error('O pedido não pode ficar depois da troca realizada.');
  request.date=date;return {monitor:next,expenses:changed};
 }
 if(row.kind==='note'&&row.id.startsWith('note-')){
  const note=next.annotations?.find(item=>`note-${item.id}`===row.id);
  if(!note)throw Error('Observação não encontrada. Recarregue o controle.');
  note.date=date;return {monitor:next,expenses:changed};
 }
 const ledger=entries.find(item=>item.id===row.id);
 if(ledger&&entries.some(item=>item.id!==ledger.id&&plateKey(item.plate)===plateKey(ledger.plate)&&item.date===date))throw Error('Já existe um lançamento desta moto nessa data. Escolha outra data para não juntar registros.');
 if(row.km!==null&&row.kind!=='setup'){
  for(const other of oilWorksheetRows(previous,entries)){
   if(other.id===row.id||other.km===null||other.kind==='setup')continue;
   if(other.date<date&&other.km>row.km||other.date>date&&other.km<row.km)throw Error('Essa data deixaria os KMs fora de ordem. Confira as leituras anteriores e seguintes.');
  }
 }
 const matches=next.history.filter(event=>ledger?event.expenseId===ledger.id||!event.expenseId&&event.date===row.date&&event.km===row.km&&(event.event==='reading'||event.event==='oil'):event.at===row.historyAt&&event.date===row.date&&event.event===row.kind);
 if(!ledger&&!matches.length)throw Error('Registro não encontrado. Recarregue o controle.');
 for(const event of matches)event.date=date;
 const latestOil=row.kind==='oil'&&next.oilDate===row.date&&next.oilKm===row.km;
 if(next.readingDate===row.date&&next.currentKm===row.km)next.readingDate=date;
 if(latestOil)next.oilDate=date;
 if(row.kind==='service'&&next.serviceDate===row.date&&next.serviceKm===row.km)next.serviceDate=date;
 if(row.kind==='oil'){
  for(const request of next.oilRequests??[]){
   if(request.completedDate!==row.date)continue;
   if(request.date>date)throw Error('A troca não pode ficar antes do pedido concluído. Corrija primeiro a data do pedido.');
   request.completedDate=date;
  }
 }
 if(!monitorSetup.safeParse(next).success)throw Error('A data precisa respeitar a última leitura e as referências de manutenção.');
 for(const entry of entries){
  if(plateKey(entry.plate)!==plateKey(row.plate))continue;
  const target=entry.id===ledger?.id,reference=row.kind==='oil'&&entry.lastChange===row.date;
  if(!target&&!reference)continue;
  changed.push({...entry,version:entry.version+1,...(target?{date}:{}),...(reference?{lastChange:date}:{})});
 }
 if(ledger){
  next.ledgerDateOverrides={...next.ledgerDateOverrides};
  if(next.ledgerDateOverrides[row.date]===ledger.id)delete next.ledgerDateOverrides[row.date];
  next.ledgerDateOverrides[date]=ledger.id;
 }
 return {monitor:next,expenses:changed};
}
