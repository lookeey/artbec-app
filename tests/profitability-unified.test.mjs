import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {emptyProfitabilityAdjustment,unifiedProfitabilityAdjustments} from '../lib/profitability-adjustments.ts';
import {PDFDocument,PDFRawStream,decodePDFRawStream} from 'pdf-lib';

test('lançamentos de R$ 500 por colaborador continuam no relatório único e no PDF',async()=>{
 await mkdir('tmp',{recursive:true});const folder=await mkdtemp(resolve('tmp','profitability-unified-'));
 const original=await readFile('lib/profitability.ts','utf8');
 const replacements={
  "import {currentPeriod} from '@/lib/month-rollover';":"const currentPeriod=()=>globalThis.__unifiedTest.today;",
  "import {getUnifiedProfitabilityAdjustments} from '@/lib/profitability-adjustment-store';":"const getUnifiedProfitabilityAdjustments=async()=>globalThis.__unifiedTest.adjustments;",
  "import {database,getRecords} from '@/lib/finance-store';":"const getRecords=async()=>globalThis.__unifiedTest.records;const database=()=>({prepare:sql=>({bind:()=>({first:async()=>null}),all:async()=>({results:globalThis.__unifiedTest.billing.map(data=>({data:JSON.stringify(data),version:1}))})})});",
  "import {getOperations} from '@/lib/operations-store';":"const getOperations=async()=>globalThis.__unifiedTest.operations;",
  "import {getManagement} from '@/lib/management-store';":"const getManagement=async()=>globalThis.__unifiedTest.management;",
 };
 let source=original;for(const [from,to] of Object.entries(replacements)){assert.ok(source.includes(from),from);source=source.replace(from,to)}
 source=source.replaceAll("'@/lib/", "'"+pathToFileURL(resolve('lib')).href+'/').replace(/from '([^']+)'/g,(all,path)=>path.startsWith('file:')?`from '${path}.ts'`:all);
 const file=resolve(folder,'report.mjs');await writeFile(file,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
 const billing=['ana','beto'].map((id,index)=>({id:`billing-2026-${index?'12':'11'}-50000000`,period:`2026-${index?'12':'11'}`,date:`2026-${index?'12':'11'}-02`,version:1,direction:'expense',category:'Ajuda de custo',description:id,amount:50000,status:'confirmed',technicianIds:[id],taxType:'none'}));
 const adjustments=unifiedProfitabilityAdjustments([]);
 globalThis.__unifiedTest={today:'2026-12',adjustments,billing,management:{staff:[{id:'ana',name:'Ana',role:'Técnico'},{id:'beto',name:'Beto',role:'Técnico'}]},records:[{kind:'Mensalidade',period:'2026-11',client:'Cliente A',amount:100000}],operations:{payroll:[],fuel:[],oil:[],maintenance:[]}};
 try{
  const {getProfitability}=await import(pathToFileURL(file).href);
  const report=await getProfitability();
  assert.equal(report.period,'global');
  for(const person of report.technicians){assert.equal(person.billingCost,50000);assert.equal(person.billingItems.length,1)}
  globalThis.__unifiedTest.today='2027-01';
  const next=await getProfitability();assert.deepEqual(next,report);
  assert.equal(globalThis.__unifiedTest.billing.length,2);
  const pdfSource=await readFile('lib/profitability-pdf.ts','utf8');
  const pdfFile=resolve(folder,'pdf.mjs');
  await writeFile(pdfFile,ts.transpileModule(pdfSource.replace("'./artbec-logo.ts'",JSON.stringify(pathToFileURL(resolve('lib/artbec-logo.ts')).href)),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
  const {renderProfitabilityPdf}=await import(pathToFileURL(pdfFile).href);
  const pdf=await PDFDocument.load(await renderProfitabilityPdf(report));
  assert.match(pdf.getTitle(),/Base única/);assert.ok(pdf.getPageCount()>0);
  const expense=(id,category,amount,technicianIds=[])=>({...billing[0],id:`billing-2026-11-${id.padEnd(8,'0')}`,category,amount,technicianIds,description:category});
  globalThis.__unifiedTest.billing.push(expense('ifood','Ifood beneficios',154000),expense('account','Contadora',54000),expense('auvo','Auvo',61500));
  const detailed=await getProfitability();
  assert.equal(detailed.billingEntries.length,5);
  assert.equal(detailed.summary.companyCost,61500);
  for(const person of detailed.technicians){
   assert.equal(person.billingItems.find(item=>item.category==='Ifood beneficios').amount,77000);
   assert.equal(person.billingItems.find(item=>item.category==='Contadora').amount,27000);
  }
  const detailedPdf=await PDFDocument.load(await renderProfitabilityPdf(detailed));
  const extracted=detailedPdf.context.enumerateIndirectObjects().flatMap(([,object])=>{
   if(!(object instanceof PDFRawStream))return [];
   const content=Buffer.from(decodePDFRawStream(object).decode()).toString('latin1');
   return [...content.matchAll(/<([0-9a-f]+)>\s*Tj/gi)].map(match=>Buffer.from(match[1],'hex').toString('latin1'));
  }).join('\n');
  assert.match(extracted,/Ifood beneficios/);assert.match(extracted,/Contadora/);assert.match(extracted,/Auvo/);
  assert.match(extracted,/R\$ 770,00/);assert.match(extracted,/R\$ 270,00/);assert.match(extracted,/R\$ 615,00/);
  assert.match(extracted,/Todos os custos/);assert.match(extracted,/Empresa/);
  await writeFile('tmp/cost-report-test.pdf',await renderProfitabilityPdf(detailed));
 }finally{delete globalThis.__unifiedTest;await rm(folder,{recursive:true,force:true})}
});
