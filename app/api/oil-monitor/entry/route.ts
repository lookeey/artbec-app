import {z} from 'zod';
import {authorize} from '@/lib/auth';
import {database} from '@/lib/finance-store';
import {originalOperations} from '@/lib/operations-store';
import {oilMonitorId,type OilMonitor} from '@/lib/oil-monitor';
import {deleteOilEntry,findOilEntry} from '@/lib/oil-entry-delete';
import type {OilDateLedger} from '@/lib/oil-date-edit';

const inputSchema=z.object({id:oilMonitorId,version:z.number().int().min(1),rowId:z.string().min(1).max(300),rowDate:z.string().date(),entryVersion:z.number().int().min(0).optional()}).strict();
export async function POST(request:Request){
 const auth=await authorize(request,['oil']);if(auth.error)return auth.error;
 if(request.headers.get('origin')!==new URL(request.url).origin||!request.headers.get('content-type')?.includes('application/json'))return Response.json({error:'Origem inválida.'},{status:403});
 try{
  const text=await request.text();if(text.length>4000)return Response.json({error:'Pedido muito extenso.'},{status:413});
  const parsed=inputSchema.safeParse(JSON.parse(text));if(!parsed.success)return Response.json({error:'Registro inválido.'},{status:400});
  const input=parsed.data,db=database(auth.user!),row=await db.prepare("SELECT data,version FROM operation_changes WHERE id=? AND entity='oilMonitor' AND deleted=0").bind(input.id).first<{data:string;version:number}>();
  if(!row||row.version!==input.version)return Response.json({error:'O controle mudou em outra janela. Recarregue antes de excluir.'},{status:409});
  const monitor={...JSON.parse(row.data),version:row.version} as OilMonitor;
  const entries=new Map<string,OilDateLedger>([...originalOperations.oil].map(([id,value])=>[id,{...(value as OilDateLedger),id,version:0}]));
  const saved=await db.prepare("SELECT id,data,version,deleted FROM operation_changes WHERE entity='oil'").all<{id:string;data:string;version:number;deleted:number}>();
  for(const entry of saved.results){if(entry.deleted)entries.delete(entry.id);else entries.set(entry.id,{...entries.get(entry.id),...JSON.parse(entry.data),id:entry.id,version:entry.version})}
  const ledger=[...entries.values()],target=findOilEntry(monitor,ledger,input.rowId);
  if(!target||target.date!==input.rowDate||target.ledgerVersion!==input.entryVersion)return Response.json({error:'O registro mudou. Recarregue antes de excluir.'},{status:409});
  let result;try{result=deleteOilEntry(monitor,target,ledger)}catch(error){return Response.json({error:(error as Error).message},{status:400})}
  const next=result.monitor,now=new Date().toISOString(),marker=crypto.randomUUID();next.version=monitor.version+1;next.lastEntryDelete=marker;
  const expected=[...result.deleted,...result.changed.map(entry=>({...entry,version:entry.version-1}))].map(entry=>({id:entry.id,version:entry.version}));
  const update=db.prepare("UPDATE operation_changes SET data=?,version=?,updated_at=? WHERE id=? AND entity='oilMonitor' AND deleted=0 AND version=? AND NOT EXISTS (SELECT 1 FROM json_each(?) expected LEFT JOIN operation_changes actual ON actual.id=json_extract(expected.value,'$.id') WHERE COALESCE(actual.version,0)!=json_extract(expected.value,'$.version') OR actual.deleted=1 OR actual.entity!='oil')").bind(JSON.stringify(next),next.version,now,next.id,input.version,JSON.stringify(expected));
  const deleteStatements=result.deleted.map(entry=>db.prepare("INSERT INTO operation_changes(id,entity,data,version,deleted,updated_at) SELECT ?,'oil',?,?,1,? WHERE EXISTS(SELECT 1 FROM operation_changes WHERE id=? AND entity='oilMonitor' AND deleted=0 AND version=? AND json_extract(data,'$.lastEntryDelete')=?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version,deleted=1,updated_at=excluded.updated_at WHERE operation_changes.entity='oil' AND operation_changes.deleted=0 AND operation_changes.version=?").bind(entry.id,JSON.stringify(entry),entry.version+1,now,next.id,next.version,marker,entry.version));
  const changeStatements=result.changed.map(entry=>db.prepare("INSERT INTO operation_changes(id,entity,data,version,deleted,updated_at) SELECT ?,'oil',?,?,0,? WHERE EXISTS(SELECT 1 FROM operation_changes WHERE id=? AND entity='oilMonitor' AND deleted=0 AND version=? AND json_extract(data,'$.lastEntryDelete')=?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version,updated_at=excluded.updated_at WHERE operation_changes.entity='oil' AND operation_changes.deleted=0 AND operation_changes.version=?").bind(entry.id,JSON.stringify(entry),entry.version,now,next.id,next.version,marker,entry.version-1));
  const writes=await db.batch([update,...deleteStatements,...changeStatements]);
  if(writes.some(write=>write.meta.changes!==1))return Response.json({error:'O registro mudou em outra janela. Recarregue o controle.'},{status:409});
  return Response.json({monitor:next,expenses:result.changed,deletedExpenseId:result.deleted[0]?.id??null},{headers:{'Cache-Control':'no-store'}});
 }catch(error){console.error('Oil entry deletion failed',error);return Response.json({error:'Não foi possível excluir o registro. Tente novamente.'},{status:503})}
}
