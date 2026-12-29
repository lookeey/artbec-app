import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {applyReview} from './apply-review-2027.mjs';
test('January review preserves blanks, paid bills, past periods and later edits',async()=>{
 const mf=new Miniflare({modules:true,script:'',d1Databases:['DB']});
 try{
 const db=await mf.getD1Database('DB');
 for(const file of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())await db.batch((await readFile('drizzle/'+file,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 const clients=['Ana','Bia','Leo','Eva'].map(name=>({id:name,name,amount:100}));
 for(const [i,c] of clients.entries())await db.prepare("INSERT INTO operation_changes(id,entity,data,version,deleted,updated_at) VALUES (?,'clientReview',?,1,0,?)").bind(c.id,JSON.stringify({clientId:c.id,newAmount:[200,null,0,300][i],decision:['left','stayed','maybe',''][i]}),new Date().toISOString()).run();
 const bills=clients.map(c=>({id:c.id,client:c.name,period:'2027-01',kind:'Mensalidade',status:'pending',amount:100,version:0}));
 bills.push({...bills[0],id:'old',period:'2026-12'},{...bills[0],id:'paid',period:'2027-02',status:'paid'});
 bills[3].period='2026-12';
 assert.deepEqual(await applyReview(db,clients,bills),{scheduled:3,updated:2,unmatched:0,ambiguous:0});
 const saved=(await db.prepare('SELECT data FROM finance_changes ORDER BY id').all()).results.map(r=>JSON.parse(r.data));
 assert.deepEqual(saved.map(r=>[r.id,r.amount]),[['Ana',200],['Leo',0]]);
 assert.equal((await applyReview(db,clients,bills)).skipped,true);
 }finally{await mf.dispose()}
});
