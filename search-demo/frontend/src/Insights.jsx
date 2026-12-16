import { useText, strategy, sourceName } from './locale';
import { Tradeoff } from './Tradeoff';
import { useState } from 'react';
import { changes, recommend } from './benchmark';

function Bars({rows,field,label,color}) {
  const tr=useText();
  const scale = field==='ndcg' ? 1 : Math.max(1,...rows.map(r=>r.p95));
  return <figure className="min-w-0">
    <figcaption className="mb-3 font-semibold">{label}</figcaption>
    {rows.map(row=><div key={row.name} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-1.5 mb-2 tabular-nums">
      <span>{strategy(row.name,tr)}</span>
      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={'h-full rounded-full '+color} style={{width:100*row[field]/scale+'%'}}/>
      </div>
      <span className="text-right">{field==='ndcg'?row.ndcg.toFixed(3):Math.ceil(row.p95)+' ms'}</span>
    </div>)}
  </figure>;
}

const signed = (value,digits) => (value>0?'+':'')+value.toFixed(digits);

export function Insights({run,rows,apply,previous}) {
  const tr=useText();
  const [applied,setApplied] = useState(false);
  const winner = recommend(run,rows);
  const diff = changes(run,previous);
  const choice = winner?.tuning;
  const best = rows.find(r=>r.name===winner?.name);
  const control = rows.find(r=>r.name==='Hybrid');
  return <div className="p-4 text-xs space-y-4">
    {rows[0].n>0 && <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <Bars rows={rows} field="ndcg" label={'nDCG@'+run.k+tr(" · 높을수록 좋음", " · Higher is better")} color="bg-blue-600"/>
      <Bars rows={rows} field="p95" label={tr("p95 · 짧을수록 좋음", "p95 · Lower is better")} color="bg-teal-600"/>
    </div>}
    {rows[0].n>0 && rows.length>1 && <Tradeoff rows={rows} run={run}/>}
    {run.sweep && <div className="bg-blue-50 p-3 rounded-lg leading-5">
      <p className="font-semibold">{tr("자동 탐색 ·", "Auto-tuning ·")} {run.limit?'p95 ≤ '+run.limit+' ms':tr("시간 제한 없음", "No time limit")}</p>
      {choice ? <>
        <p>{tr("추천 후보 ·", "Candidate ·")} {strategy(winner.name,tr)} {tr("· 가중치", "· Weights")} {choice.weights.join(' / ')} {tr("· 후보", "· Window")} {choice.rerankCandidates}{tr("건", "")}</p>
        <p>{tr("조건 내 nDCG가 가장 높고 동점이면 p95가 짧은 설정입니다. 별도 질문 세트로 재검증하세요.", "Highest eligible nDCG, with lower p95 breaking ties. Validate on held-out queries.")}</p>
        <p className="font-semibold">{tr("Hybrid 기준 대비 · nDCG", "Against Hybrid · nDCG")} {signed(best.ndcg-control.ndcg,3)}
          {control.ndcg>0 && ' ('+signed(100*(best.ndcg-control.ndcg)/control.ndcg,1)+'%)'} · p95 {signed(best.p95-control.p95,1)} ms</p>
        {apply && <button className="mt-2 rounded-lg bg-blue-700 px-3 py-2 text-white" onClick={()=>{apply(choice);setApplied(true);}}>{tr("추천 설정 적용", "Apply recommendation")}</button>}
        {applied && <p role="status">{tr("Hybrid에 적용했습니다. 일반 비교에서 다시 실행하세요.", "Applied to Hybrid. Run a standard comparison to validate.")}</p>}
      </> : <p>{tr("추천 보류 · 모든 요청이 성공하고 시간 조건을 만족하는 0점 초과 후보가 필요합니다.", "No recommendation. All requests must succeed and at least one eligible candidate must have positive nDCG.")}</p>}
    </div>}
    {previous && <div className="border-t pt-3 leading-6">
      <h3 className="font-semibold">{tr("기준 실험 대비 변화", "Change from baseline")}</h3>
      {!diff.length && <p>{tr("질문과 정답, Top K, 반복 수가 같고 공통 전략이 있는 정상 완료 실험만 비교합니다.", "Comparison requires the same queries, labels, depth and repeats, a shared strategy and two complete runs.")}</p>}
      {diff.map(d=><p key={d.name} className="flex flex-wrap gap-x-3">
        <b>{strategy(d.name,tr)}</b>
        <span className={d.ndcg<0?'text-red-700':'text-slate-700'}>nDCG {signed(d.ndcg,4)} {d.ndcg<0 && tr("하락", "lower")}</span>
        <span className={d.p95>0?'text-amber-800':'text-slate-700'}>p95 {signed(d.p95,1)} ms</span>
      </p>)}
      <p>{tr("동일 이름의 전략을 비교합니다. 설정과 색인 변경 여부를 확인하세요.", "Strategies match by name. Check for changes in settings and indexed data.")}</p>
    </div>}
  </div>;
}

export function History({runs,active,show,baseline,select,clear}) {
  const tr=useText();
  if (!runs.length) return null;
  const label = r=>new Date(r.startedAt).toLocaleTimeString(tr('ko-KR','en-US'))+' · '+sourceName(r.source,tr)+' · Top '+r.k+' · '+(r.sweep?tr("탐색", "Sweep"):tr("비교", "Standard"))+(r.stopped?tr(" · 중지", " · Stopped"):r.samples.some(s=>s.error)?tr(" · 실패", " · Failed"):'');
  return <section className="bg-white p-4 border rounded-xl text-xs mb-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-semibold text-sm">{tr("실험 이력 · 최근", "Recent runs ·")} {runs.length}{tr("건", "")}</h2>
      <button className="underline text-slate-600 py-2" onClick={clear}>{tr("이력 지우기", "Clear history")}</button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {[[tr("표시할 결과", "Displayed run"),active,show],[tr("비교 기준", "Baseline run"),baseline,select]].map(([name,value,change],i)=>
        <label key={name} className="min-w-0">{name}
          <select className="w-full border p-2 mt-1 rounded-lg" value={value?.startedAt??''}
            onChange={e=>change(runs.find(r=>r.startedAt===e.target.value))}>
            {i===1 && <option value="">{tr("비교 안 함", "No comparison")}</option>}
            {runs.map(r=><option key={r.startedAt} value={r.startedAt} disabled={i===1 && r===active}>{label(r)}</option>)}
          </select>
        </label>)}
    </div>
    <p className="mt-2 text-slate-500">{tr("이 탭에서 최근 5건을 보관합니다. 새로고침하면 사라집니다. 결과 선택은 현재 설정에 영향을 주지 않습니다.", "This tab keeps five runs until reload. Viewing a run leaves the current settings unchanged.")}</p>
  </section>;
}
