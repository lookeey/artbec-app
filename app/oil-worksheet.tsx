'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {CheckCircle2,ClipboardCheck,Droplets,Plus,Save,X} from 'lucide-react';
import {businessToday} from '@/lib/month-rollover';
import {formatKm,kmInput,kmStatus,type OilMonitor} from '@/lib/oil-monitor';
import {oilWorksheetRows} from '@/lib/oil-worksheet';
import type {OilItem} from './operations-panel';

const dateLabel=(value:string)=>value?value.split('-').reverse().join('/'):'—';
const money=(value:number)=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const labels={reading:'Leitura de KM',oil:'Óleo trocado',service:'Revisão',setup:'Referência',note:'Observação',request:'Troca solicitada'};

export default function OilWorksheet({monitor:m,expenses,period,tone,busy,save,advanced}:{monitor:OilMonitor;expenses:OilItem[];period:string;tone:number;busy:boolean;save:(body:unknown)=>Promise<boolean>;advanced:ReactNode}){
 const [date,setDate]=useState(businessToday()),[km,setKm]=useState(''),[notes,setNotes]=useState(''),[message,setMessage]=useState(''),[changing,setChanging]=useState(false),[oilDate,setOilDate]=useState(businessToday()),[oilKm,setOilKm]=useState(String(m.currentKm)),[amount,setAmount]=useState('');
 useEffect(()=>{setDate(businessToday().startsWith(period)?businessToday():`${period}-01`)},[period]);
 const rows=oilWorksheetRows(m,expenses,period),status=kmStatus(m.currentKm,m.oilKm,1000),pending=(m.oilRequests??[]).filter(request=>!request.completedDate),latest=pending.at(-1);
 const badge=latest?'Troca solicitada':status.state==='due'?'Troca vencida':status.state==='soon'?'Perto de trocar':'Em dia';
 async function annotate(event:React.FormEvent){
  event.preventDefault();setMessage('');const value=kmInput(km);
  if(km.trim()&&(value===null||!Number.isFinite(value))){setMessage('Informe um KM inteiro, como 78.833.');return}
  if(value===null&&!notes.trim()){setMessage('Informe o KM ou escreva uma observação.');return}
  if(await save({mode:value===null?'note':'reading',id:m.id,version:m.version,readingDate:date,...(value===null?{}:{currentKm:value}),notes:notes.trim()})){setKm('');setNotes('');setMessage('Anotação salva. Se ela for de outro mês, consulte o mês da data informada.');}
 }
 async function confirmOil(event:React.FormEvent){
  event.preventDefault();setMessage('');const value=kmInput(oilKm),cost=Math.round(Number(amount.includes(',')?amount.replace(/\./g,'').replace(',','.'):amount)*100);
  if(value===null||!Number.isFinite(value)||!amount.trim()||!Number.isSafeInteger(cost)||cost<0){setMessage('Confira o KM e o valor pago na troca.');return}
  if(await save({mode:'oil',id:m.id,version:m.version,currentKm:value,readingDate:oilDate,amount:cost})){setChanging(false);setAmount('');setMessage('Troca realizada e gasto salvos. A próxima troca será em mais 1.000 km.');}
 }
 return <article className={`oil-sheet tone-${tone%5}`}>
  <header className="oil-sheet-heading"><div className="oil-sheet-person"><span className="oil-sheet-initial">{m.technician.trim()[0]}</span><div><h3>{m.technician}</h3><p>{m.plate} <span>· Controle por moto</span></p></div></div><span className={`oil-sheet-status ${latest?'requested':status.state}`}>{latest?<ClipboardCheck size={15}/>:status.state==='ok'?<CheckCircle2 size={15}/>:<Droplets size={15}/>} {badge}</span></header>
  <div className="oil-sheet-reference"><span>Última leitura <strong>{formatKm(m.currentKm)} km</strong><small>{dateLabel(m.readingDate)}</small></span><span>Última troca <strong>{formatKm(m.oilKm)} km</strong><small>{dateLabel(m.oilDate)}{m.importReference?.oilKm===m.oilKm&&m.importReference.oilDate===m.oilDate?' · referência aproximada da planilha':''}</small></span><span>Próxima troca <strong>{formatKm(status.next!)} km</strong><small>{status.remaining!<=0?`${formatKm(-status.remaining!)} km além do limite`:`Faltam ${formatKm(status.remaining!)} km`}</small></span><div className="oil-sheet-actions"><button disabled={busy||!!latest} onClick={async()=>{setMessage('');if(await save({mode:'request',id:m.id,version:m.version,requestDate:businessToday()}))setMessage('Pedido de troca salvo. O aviso fica aberto até registrar a troca realizada.')}}><ClipboardCheck size={15}/>{latest?'Pedido registrado':'Pedir troca'}</button><button className="oil-monitor-primary" disabled={busy} onClick={()=>{setOilKm(String(m.currentKm));setOilDate(businessToday());setChanging(true);setMessage('')}}><Droplets size={15}/>Registrar troca</button></div></div>
  {latest&&<p className="oil-sheet-pending">Pediu para trocar em <strong>{dateLabel(latest.date)}</strong> · aguardando confirmação da troca.</p>}
  <div className="oil-sheet-table"><table><caption>Anotações de {m.technician} · {period.split('-').reverse().join('/')} · {rows.length} registros</caption><thead><tr><th>Data</th><th>Técnico / placa</th><th>KM anotado</th><th>Registro</th><th>Observações</th><th>Valor pago</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className={row.kind==='oil'?'is-change':row.kind==='request'&&!row.completedDate?'is-request':''}><td>{dateLabel(row.date)}</td><td>{row.technician&&<strong>{row.technician}</strong>}<span>{row.plate}</span></td><td className="oil-sheet-number">{row.km===null?'—':formatKm(row.km)}</td><td><span className={`oil-sheet-event ${row.kind}`}>{row.kind==='request'&&row.completedDate?'Pedido concluído':labels[row.kind]}</span></td><td>{row.notes||'—'}{row.completedDate&&<small>Óleo trocado em {dateLabel(row.completedDate)}</small>}</td><td className="oil-sheet-number">{row.amount===null?'—':money(row.amount)}</td></tr>)}{!rows.length&&<tr><td colSpan={6} className="oil-sheet-empty">Nenhuma anotação neste mês. Registre a primeira linha abaixo ou escolha outro mês.</td></tr>}</tbody></table></div>
  <form className="oil-sheet-new-row" onSubmit={annotate}><fieldset disabled={busy}><legend><Plus size={15}/>Nova anotação</legend><label>Data<input type="date" required max={businessToday()} value={date} onChange={event=>setDate(event.target.value)}/></label><label>KM da moto<input inputMode="numeric" value={km} onChange={event=>setKm(event.target.value)} placeholder="Ex.: 78.833" aria-label={`Anotar KM de ${m.technician} - ${m.plate}`}/></label><label className="oil-sheet-notes">Observação<input value={notes} onChange={event=>setNotes(event.target.value)} maxLength={500} placeholder="Ex.: férias, falou com Wellington…"/></label><button className="oil-monitor-primary" type="submit" disabled={busy}><Save size={15}/>{busy?'Salvando…':'Salvar anotação'}</button><small>Uma observação sem KM não altera a quilometragem. Salvar KM não confirma troca de óleo.</small></fieldset></form>
  {changing&&<form className="oil-sheet-change" onSubmit={confirmOil}><fieldset disabled={busy}><legend><Droplets size={17}/>Troca de óleo realizada</legend><p>Preencha somente depois que o óleo tiver sido trocado. Este registro também salva o gasto.</p><div><label>Data da troca<input type="date" min={m.oilDate} max={businessToday()} required value={oilDate} onChange={event=>setOilDate(event.target.value)}/></label><label>KM na troca<input required inputMode="numeric" value={oilKm} onChange={event=>setOilKm(event.target.value)}/></label><label>Valor pago (R$)<input required inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)} placeholder="Ex.: 35,00"/></label><button type="button" onClick={()=>setChanging(false)}><X size={15}/>Cancelar</button><button className="oil-monitor-primary" type="submit"><Save size={15}/>Confirmar troca e gasto</button></div></fieldset></form>}
  {message&&<p className="oil-sheet-feedback" role="status">{message}</p>}
  <details className="oil-sheet-advanced"><summary>Revisão da moto, referências e histórico completo</summary>{advanced}</details>
 </article>;
}
