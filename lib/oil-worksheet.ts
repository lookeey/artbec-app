import type {OilMonitor} from './oil-monitor';

type Ledger={id:string;version?:number;date:string;plate:string;technician:string;odometer:number|null;entryType?:'reading'|'oil';amount:number|null;notes:string};
export type OilWorksheetRow={id:string;date:string;plate:string;technician:string;km:number|null;kind:'reading'|'oil'|'service'|'setup'|'note'|'request';notes:string;amount:number|null;completedDate?:string;ledgerVersion?:number;historyAt?:string};
const plateKey=(plate:string)=>plate.replace(/[^a-z0-9]/gi,'').toUpperCase();

// A saved daily ledger entry is authoritative over the matching history event.
export function oilWorksheetRows(m:OilMonitor,expenses:Ledger[],period?:string):OilWorksheetRow[]{
 const ledger=expenses.filter(item=>plateKey(item.plate)===plateKey(m.plate));
 const rows:OilWorksheetRow[]=ledger.map(item=>({id:item.id,date:item.date,plate:item.plate,technician:item.technician,km:item.odometer,kind:item.entryType==='reading'?'reading':item.entryType==='oil'||item.amount!==null?'oil':'reading',notes:item.notes,amount:item.amount,ledgerVersion:item.version??0}));
 const history=new Map<string,OilWorksheetRow>();
 for(const event of m.history){
  if(event.expenseId&&ledger.some(item=>item.id===event.expenseId))continue;
  if((event.event==='reading'||event.event==='oil')&&ledger.some(item=>item.date===event.date&&item.odometer===event.km))continue;
  const key=event.expenseId??`${event.date}:${event.event}:${event.event==='note'?event.at:''}`;
  history.set(key,{id:`history-${key}`,date:event.date,plate:m.plate,technician:'',km:event.event==='note'?null:event.km,kind:event.event,notes:event.notes??(event.event==='setup'?'Referências cadastradas / ajustadas':''),amount:event.amount??null,historyAt:event.at});
 }
 rows.push(...history.values());
 for(const note of m.annotations??[])rows.push({id:`note-${note.id}`,date:note.date,plate:note.plate??m.plate,technician:note.technician??'',km:null,kind:'note',notes:note.notes,amount:null});
 for(const request of m.oilRequests??[])rows.push({id:`request-${request.id}`,date:request.date,plate:request.plate,technician:request.technician,km:null,kind:'request',notes:`Pedi para trocar · ${request.requestedBy}`,amount:null,completedDate:request.completedDate});
 return rows.filter(row=>!period||row.date.startsWith(period)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
