import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';

test('excluir a troca apaga o gasto e restaura a contagem em uma única gravação',async()=>{
 await mkdir('tmp',{recursive:true});const folder=await mkdtemp(resolve('tmp','oil-entry-delete-'));
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE operation_changes(id TEXT PRIMARY KEY,entity TEXT,data TEXT,version INTEGER,deleted INTEGER,updated_at TEXT)');
 const db={prepare(sql){let values=[];const statement={bind(...args){values=args;return statement},async first(){return sqlite.prepare(sql).get(...values)??null},async all(){return {results:sqlite.prepare(sql).all(...values)}},async run(){const result=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}}}};return statement},async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sqlite.exec('COMMIT');return results}catch(error){sqlite.exec('ROLLBACK');throw error}}};
 globalThis.__oilEntryDeleteTest={db};
 const monitor={id:'oilMonitor-'+randomUUID(),version:2,technician:'Genilson',plate:'GDM8147',currentKm:222520,readingDate:'2026-12-09',oilKm:222520,oilDate:'2026-12-09',serviceKm:null,serviceDate:'',history:[{date:'2026-12-04',km:179896,event:'reading',at:'a',expenseId:'oil-reading'},{date:'2026-12-09',km:222520,event:'oil',at:'b',expenseId:'oil-change'}],importReference:{source:'planilha',oilRow:1,oilReadingDate:'2026-10-20',currentReadingDate:'2026-10-20',approximate:true,oilKm:178000,oilDate:'2026-10-20',currentKm:179000,readingDate:'2026-10-20'}};
 const reading={id:'oil-reading',version:1,date:'2026-12-04',plate:'GDM8147',technician:'Genilson',odometer:179896,entryType:'reading',amount:null,notes:'Leitura',lastChange:'2026-10-20'};
 const change={id:'oil-change',version:1,date:'2026-12-09',plate:'GDM8147',technician:'Genilson',odometer:222520,entryType:'oil',amount:4200,notes:'Troca',lastChange:'2026-12-09'};
 for(const [entity,data] of [['oilMonitor',monitor],['oil',reading],['oil',change]])sqlite.prepare('INSERT INTO operation_changes VALUES (?,?,?,?,0,?)').run(data.id,entity,JSON.stringify(data),data.version,'before');
 try{
  let source=await readFile('app/api/oil-monitor/entry/route.ts','utf8');
  source=source.replace("import {authorize} from '@/lib/auth';","const authorize=async()=>({user:{id:'tester',displayName:'Teste'},error:null});").replace("import {database} from '@/lib/finance-store';","const database=()=>globalThis.__oilEntryDeleteTest.db;").replace("import {originalOperations} from '@/lib/operations-store';","const originalOperations={oil:new Map()};");
  source=source.replaceAll("'@/lib/","'"+pathToFileURL(resolve('lib')).href+'/').replace(/from '([^']+)'/g,(all,path)=>path.startsWith('file:')?`from '${path}.ts'`:all);
  const file=resolve(folder,'route.mjs');await writeFile(file,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
  const {POST}=await import(pathToFileURL(file).href),body={id:monitor.id,version:2,rowId:'oil-change',rowDate:'2026-12-09',entryVersion:1};
  const request=()=>new Request('https://artbec.test/api/oil-monitor/entry',{method:'POST',headers:{origin:'https://artbec.test','content-type':'application/json'},body:JSON.stringify(body)});
  const response=await POST(request());assert.equal(response.status,200,await response.clone().text());
  const result=await response.json();assert.equal(result.deletedExpenseId,'oil-change');assert.equal(result.monitor.currentKm,179896);assert.equal(result.monitor.oilKm,178000);
  assert.equal(sqlite.prepare('SELECT deleted FROM operation_changes WHERE id=?').get('oil-change').deleted,1);
  assert.equal(sqlite.prepare('SELECT deleted FROM operation_changes WHERE id=?').get('oil-reading').deleted,0);
  assert.equal((await POST(request())).status,409);
 }finally{sqlite.close();delete globalThis.__oilEntryDeleteTest;await rm(folder,{recursive:true,force:true})}
});
