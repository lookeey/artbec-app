import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {migrationRuntime} from './import-initial-data.mjs';
import {billingKey} from '../lib/annual-adjustments.ts';
import {monthlyCancellations,monthlyCancelled} from '../lib/monthly-billing.ts';

const id='annualAdjustment-client-review-2027-01', period='2027-01';
export async function applyReview(db,customers,records){
  const operations=async entity=>(await db.prepare('SELECT data FROM operation_changes WHERE entity=? AND deleted=0').bind(entity).all()).results.map(r=>JSON.parse(r.data));
  if(await db.prepare('SELECT id FROM operation_changes WHERE id=?').bind(id+'-applied').first())return {skipped:true};
  const reviews=(await operations('clientReview')).filter(r=>Number.isSafeInteger(r.newAmount)&&r.newAmount>=0);
  if(!reviews.length)return {empty:true};
  const clients=new Map(customers.map(c=>[c.id,c]));
  for(const c of (await db.prepare("SELECT * FROM management_changes WHERE entity='client'").all()).results){
    if(c.deleted)clients.delete(c.id);
    else clients.set(c.id,{...JSON.parse(c.data),version:c.version});
  }
  const bills=new Map(records.map(r=>[r.id,r]));
  for(const r of (await db.prepare('SELECT * FROM finance_changes').all()).results)
    bills.set(r.id,{...JSON.parse(r.data),version:r.version});
  const rules=await monthlyCancellations(db);
  const monthly=[...bills.values()].filter(r=>r.kind==='Mensalidade'&&/^\d{4}-\d{2}$/.test(r.period)&&!monthlyCancelled(r,rules));
  const rows=[],before=[],unmatched=[],ambiguous=[];
  for(const review of reviews){
    const c=clients.get(review.clientId);
    if(!c){unmatched.push(review.clientId);continue}
    const key=billingKey(c.name);
    const matches=monthly.filter(r=>billingKey(r.client)===key);
    const recent=matches.filter(r=>r.period>=period||r.period==='2026-12');
    if(!key||!matches.length){unmatched.push(c.id);continue}
    if([...clients.values()].filter(v=>billingKey(v.name)===key).length!==1||new Set(recent.map(r=>r.period)).size!==recent.length){
      ambiguous.push(c.id);continue;
    }
    rows.push({clientId:c.id,name:c.name,billingName:c.name,include:true,base:c.amount,newAmount:review.newAmount,version:c.version});
    for(const r of recent)if(r.period>=period&&r.status!=='paid'&&r.amount!==review.newAmount)before.push(r);
  }
  const at=new Date().toISOString(),user='Conferência de janeiro de 2027';
  const updated=before.map(r=>({...r,amount:rows.find(v=>billingKey(v.billingName)===billingKey(r.client)).newAmount,
    amountNote:'',net:null,netNote:'Reajuste anual aplicado. Confira o valor líquido.',annualAdjustmentId:id,version:(r.version??0)+1}));
  const plan={id:id+'-applied',period,at,user,rows,clients:rows,records:updated,before,unmatched,ambiguous,total:rows.reduce((s,r)=>s+r.newAmount,0)};
  await db.batch([
    db.prepare('INSERT OR REPLACE INTO audit_context(id,actor_id,actor_name) VALUES(1,?,?)').bind('system:'+id,user),
    db.prepare("INSERT INTO operation_changes(id,entity,data,version,deleted,updated_at) VALUES (?,'annualAdjustmentApply',?,1,0,?)").bind(plan.id,JSON.stringify(plan),at),
    ...updated.map(r=>db.prepare('INSERT INTO finance_changes(id,data,version,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version,updated_at=excluded.updated_at').bind(r.id,JSON.stringify(r),r.version,at)),
    db.prepare('DELETE FROM audit_context WHERE id=1')
  ]);
  return {scheduled:rows.length,updated:updated.length,unmatched:unmatched.length,ambiguous:ambiguous.length};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const load=async path=>JSON.parse(await readFile(path,'utf8'));
  const mf=migrationRuntime(await load('/app/dist/server/wrangler.docker.json'),'/app/.wrangler/state');
  try{
    console.log('Reajustes janeiro 2027',await applyReview(await mf.getD1Database('DB'),(await load('/app/data/management.json')).customers,(await load('/app/data/source.json')).records));
  }finally{await mf.dispose()}
}
