import { useState } from 'react';
import { useText, strategy } from './locale';
import { budget } from './benchmark';

const colors=['#2563eb','#0f766e','#a21caf','#c2410c','#4f46e5','#be123c','#3f6212'];

export function Tradeoff({rows,run}) {
  const t=useText();
  const [active,select]=useState(0);
  const [fees,setFees]=useState(['','']);
  const priced=fees.every(v=>v.trim() && Number.isFinite(+v) && +v>=0);
  const points=rows.map((row,i)=>{
    const {semantic,candidates}=budget([run.methods[i]],1);
    return {...row,semantic,candidates,cost:semantic*fees[0]+candidates*fees[1],i};
  });
  const ceiling=Math.max(1,...points.map(p=>p.p95))*1.1;
  const maxCost=Math.max(...points.map(p=>p.cost));
  const chosen=points[active];
  return <figure className="bg-slate-50 border rounded-xl p-4">
    <figcaption className="font-semibold text-sm">{t('품질 · 지연 시간 · 비용','Quality, latency and cost')}</figcaption>
    <p className="mt-1 leading-5">{t('왼쪽 위에 가까울수록 빠르고 검색 품질이 높습니다.','The upper left favors faster, more relevant results.')} {priced?t('원 크기는 추정 비용입니다.','Bubble size reflects estimated cost.'):t('원 크기는 재정렬 후보 상한입니다.','Bubble size reflects the rerank window.')}</p>
    <div className="grid sm:grid-cols-[1fr_12rem] gap-4 items-center">
      <div className="pl-8 pr-4 py-5">
        <div className="mb-3 font-semibold">nDCG@{run.k}</div>
        <div className="relative h-44 border-b border-l border-slate-400 bg-white">
          {[0,.25,.5,.75,1].map(y=><div key={y} className="absolute w-full border-t border-dashed border-slate-200" style={{bottom:y*100+'%'}}>
            <span className="absolute right-full mr-2 -translate-y-1/2">{y}</span>
          </div>)}
          {run.limit>0 && run.limit<ceiling && <div style={{left:100*run.limit/ceiling+'%'}} className="absolute h-full border-l-2 border-dashed border-orange-600" title={'p95 '+run.limit+' ms'}/>}
          {points.map(p=>{
            const size=10+20*Math.sqrt(priced?(maxCost?p.cost/maxCost:0):p.candidates/100);
            return <button key={p.name} aria-label={t('선택 ','Select ')+strategy(p.name,t)} aria-pressed={active===p.i}
              onClick={()=>select(p.i)} className="absolute rounded-full border-2 border-white -translate-x-1/2 translate-y-1/2"
              style={{left:100*p.p95/ceiling+'%',bottom:100*p.ndcg+'%',backgroundColor:colors[p.i],width:size,height:size,
                zIndex:p.i===active?2:1,boxShadow:p.i===active?'0 0 0 2px #0f172a':'none'}}/>;
          })}
        </div>
        <div className="flex justify-between mt-4"><span>0</span><b>p95 (ms)</b><span>{Math.ceil(ceiling)}</span></div>
      </div>
      <div className="flex sm:flex-col flex-wrap gap-1">
        {points.map(p=><button key={p.name} aria-pressed={active===p.i} className={'p-2 text-left rounded-lg border '+(active===p.i?'border-slate-700 bg-white':'border-transparent')}
          onClick={()=>select(p.i)}>
          <span className="inline-block rounded-full h-2.5 w-2.5 mr-2" style={{backgroundColor:colors[p.i]}}/>{strategy(p.name,t)}
          {priced && <span className="ml-2 tabular-nums">{+p.cost.toPrecision(4)}</span>}
        </button>)}
      </div>
    </div>
    <p className="font-semibold leading-6" aria-live="polite">{strategy(chosen.name,t)} · nDCG {chosen.ndcg.toFixed(3)} · p95 {Math.round(chosen.p95)} ms · {t('재정렬 최대','Max reranked')} {chosen.candidates}
      {priced && ' · '+t('질문당 추정 비용','Est. per query')+' '+Number(chosen.cost.toPrecision(4))}</p>
    <details className="mt-2">
      <summary className="cursor-pointer text-blue-700 py-1">{t('단가로 비용 비교','Estimate cost with unit prices')}</summary>
      <p className="my-2">{t('동일 통화로 두 단가를 입력하세요. 질문당 계획량으로 계산하며 실제 청구액과 다를 수 있습니다.','Enter both prices in one currency. Estimates use planned volumes per query. Billing may differ.')}</p>
      <div className="grid sm:grid-cols-2 gap-2">
        {[t('의미 검색 1회','Per semantic query'),t('재정렬 후보 1건','Per rerank candidate')].map((label,i)=>
          <label key={i}>{label}<input type="number" min="0" step="any" className="mt-1 w-full border p-2 rounded-lg" value={fees[i]} onChange={e=>setFees(fees.map((v,j)=>i===j?e.target.value:v))}/></label>)}
      </div>
      {!priced && fees.some(Boolean) && <p role="alert">{t('두 항목에 0 이상 값을 입력하세요.','Enter two nonnegative amounts.')}</p>}
    </details>
  </figure>;
}
