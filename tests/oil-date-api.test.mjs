import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';

test('date API preserves ledger identity, rejects stale writes atomically and permits later readings',async()=>{
 await mkdir('tmp',{recursive:true});const folder=await mkdtemp(resolve('tmp','oil-date-api-'));
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('CREATE TABLE operation_changes(id TEXT PRIMARY KEY,entity TEXT,data TEXT,version INTEGER,deleted INTEGER,updated_at TEXT)');
 const db={prepare(sql){let values=[];const handle={bind(...args){values=args;return handle},async first(){return sqlite.prepare(sql).get(...values)??null},async all(){return {results:sqlite.prepare(sql).all(...values)}},async run(){const result=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}}}};return handle},async batch(statements){if(globalThis.__oilDateTest.beforeBatch){const callback=globalThis.__oilDateTest.beforeBatch;delete globalThis.__oilDateTest.beforeBatch;callback()}sqlite.exec('BEGIN');try{const result=[];for(const statement of statements)result.push(await statement.run());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}};
 globalThis.__oilDateTest={db};
 const hex=createHash('sha256').update('ABC1234:2026-12-04').digest('hex').slice(0,32),readingId='oil-'+[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
 const monitor={id:'oilMonitor-'+randomUUID(),version:3,technician:'Vasco',plate:'ABC1234',currentKm:60000,readingDate:'2026-12-04',oilKm:59000,oilDate:'2026-11-25',serviceKm:null,serviceDate:'',history:[{event:'reading',date:'2026-12-04',km:60000,at:'before',expenseId:readingId}]};
 const reading={id:readingId,version:2,date:'2026-12-04',plate:'ABC1234',technician:'Vasco',odometer:60000,entryType:'reading',amount:null,notes:'Observação preservada',lastChange:'2026-11-25'};
 const seed=()=>{sqlite.exec('DELETE FROM operation_changes');for(const [entity,data] of [['oilMonitor',monitor],['oil',reading]])sqlite.prepare('INSERT INTO operation_changes VALUES (?,?,?,?,0,?)').run(data.id,entity,JSON.stringify(data),data.version,'before')};
 const read=id=>sqlite.prepare('SELECT data,version FROM operation_changes WHERE id=?').get(id);
 const request=(path,body,origin='https://artbec.test')=>new Request('https://artbec.test'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
 async function loadRoute(file,name){
  let source=await readFile(file,'utf8');
  const replacements={"import {authorize} from '@/lib/auth';":"const authorize=async()=>({user:{id:'tester',displayName:'Teste'},error:null});","import {database} from '@/lib/finance-store';":"const database=()=>globalThis.__oilDateTest.db;","import {originalOperations} from '@/lib/operations-store';":"const originalOperations={oil:new Map()};","import {businessToday} from '@/lib/month-rollover';":"const businessToday=()=> '2026-12-04';","import {getOilMonitors} from '@/lib/oil-monitor-store';":"const getOilMonitors=async()=>[];"};
  for(const [from,to] of Object.entries(replacements))source=source.replace(from,to);
  source=source.replaceAll("'@/lib/","'"+pathToFileURL(resolve('lib')).href+'/').replace(/from '([^']+)'/g,(all,path)=>path.startsWith('file:')?`from '${path}.ts'`:all);
  const target=resolve(folder,name+'.mjs');await writeFile(target,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);return import(pathToFileURL(target).href);
 }
 try{
  const dates=await loadRoute('app/api/oil-monitor/date/route.ts','dates'),normal=await loadRoute('app/api/oil-monitor/route.ts','normal');
  const body={id:monitor.id,version:3,rowId:readingId,previousDate:'2026-12-04',date:'2026-12-03',entryVersion:2};
  seed();const response=await dates.POST(request('/api/oil-monitor/date',body));assert.equal(response.status,200,await response.clone().text());
  assert.equal(JSON.parse(read(readingId).data).date,'2026-12-03');assert.equal(JSON.parse(read(readingId).data).notes,reading.notes);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM operation_changes WHERE entity='oil'").get().n,1);
  const saved=await response.json();
  // The old deterministic ID now belongs to the corrected date: a new reading
  // on the old date must not overwrite it or duplicate the corrected row.
  const later=await normal.POST(request('/api/oil-monitor',{mode:'reading',id:monitor.id,version:saved.monitor.version,currentKm:60010,readingDate:'2026-12-04'}));assert.equal(later.status,200,await later.clone().text());
  assert.equal(JSON.parse(read(readingId).data).date,'2026-12-03');
  assert.equal(sqlite.prepare("SELECT count(*) n FROM operation_changes WHERE entity='oil'").get().n,2);
  seed();globalThis.__oilDateTest.beforeBatch=()=>sqlite.prepare('UPDATE operation_changes SET version=version+1 WHERE id=?').run(readingId);
  const conflict=await dates.POST(request('/api/oil-monitor/date',body));assert.equal(conflict.status,409);
  assert.equal(read(monitor.id).version,3);assert.equal(JSON.parse(read(readingId).data).date,'2026-12-04');
  seed();assert.equal((await dates.POST(request('/api/oil-monitor/date',{...body,date:'2026-12-05'}))).status,400);
  assert.equal((await dates.POST(request('/api/oil-monitor/date',body,'https://other.test'))).status,403);
  assert.equal(read(monitor.id).version,3);
 }finally{sqlite.close();delete globalThis.__oilDateTest;await rm(folder,{recursive:true,force:true})}
});
