import {z} from 'zod';
import {authorize} from '@/lib/auth';
import {database} from '@/lib/finance-store';
import {getManagement} from '@/lib/management-store';

const rowSchema=z.object({clientId:z.string().regex(/^client-[a-z0-9-]+$/i),newAmount:z.number().int().min(0).max(99999999900).nullable(),decision:z.enum(['','stayed','left','maybe'])});
const recordId=(id:string)=>`client-review-${id}`;

export async function GET(request:Request){
 const auth=await authorize(request,['client-review']);if(auth.error)return auth.error;
 try{
  const [management,saved]=await Promise.all([getManagement(),database().prepare("SELECT id,data,version FROM operation_changes WHERE entity='clientReview' AND deleted=0").all<{id:string;data:string;version:number}>()]);
  const byId=new Map(saved.results.map(row=>[row.id,{...JSON.parse(row.data),version:row.version}]));
  const applied=await database().prepare("SELECT data FROM operation_changes WHERE id='annualAdjustment-client-review-2027-01-applied' AND deleted=0").first<{data:string}>();
  const plan=applied?JSON.parse(applied.data):null;
  const exceptions=new Set([...(plan?.unmatched??[]),...(plan?.ambiguous??[])]);
  const review2027=plan?{count:plan.rows.length,exceptions:management.customers.filter(c=>exceptions.has(c.id)).map(c=>c.name)}:null;
  return Response.json({review2027,rows:management.customers.map(client=>({clientId:client.id,name:client.name,currentAmount:client.amount,newAmount:null,decision:'',version:0,...byId.get(recordId(client.id))})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))},{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({error:'Não foi possível carregar a conferência.'},{status:503})}
}

export async function POST(request:Request){
 const auth=await authorize(request,['client-review']);if(auth.error)return auth.error;
 if(request.headers.get('origin')!==new URL(request.url).origin||!request.headers.get('content-type')?.includes('application/json'))return Response.json({error:'Origem inválida.'},{status:403});
 try{
  const body=z.object({row:rowSchema,version:z.number().int().min(0)}).parse(await request.json());
  const management=await getManagement();if(!management.customers.some(client=>client.id===body.row.clientId))return Response.json({error:'Cliente não encontrado.'},{status:404});
  const now=new Date().toISOString(),id=recordId(body.row.clientId),nextVersion=body.version+1;
  const result=await database(auth.user!).prepare("INSERT INTO operation_changes(id,entity,data,version,deleted,updated_at) VALUES (?,'clientReview',?,?,0,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version,deleted=0,updated_at=excluded.updated_at WHERE operation_changes.entity='clientReview' AND operation_changes.version=?").bind(id,JSON.stringify(body.row),nextVersion,now,body.version).run();
  if(result.meta.changes!==1)return Response.json({error:'Esta conferência mudou em outra janela. Atualize a lista.'},{status:409});
  return Response.json({version:nextVersion});
 }catch(e){return Response.json({error:e instanceof z.ZodError?'Confira o valor informado.':'Não foi possível salvar a conferência.'},{status:400})}
}
