import { useState } from 'react';
import { changes, recommend } from './benchmark';

function Bars({rows,field,label,color}) {
  const scale = field==='ndcg' ? 1 : Math.max(1,...rows.map(r=>r.p95));
  return <figure className="min-w-0">
    <figcaption className="mb-3 font-semibold">{label}</figcaption>
    {rows.map(row=><div key={row.name} className="grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-1.5 mb-2 tabular-nums">
      <span>{row.name}</span>
      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={'h-full rounded-full '+color} style={{width:100*row[field]/scale+'%'}}/>
      </div>
      <span className="text-right">{field==='ndcg'?row.ndcg.toFixed(3):Math.ceil(row.p95)+' ms'}</span>
    </div>)}
  </figure>;
}

const signed = (value,digits) => (value>0?'+':'')+value.toFixed(digits);

export function Insights({run,rows,apply,previous}) {
  const [applied,setApplied] = useState(false);
  const winner = recommend(run,rows);
  const diff = changes(run,previous);
  const choice = winner?.tuning;
  return <div className="p-4 text-xs space-y-4">
    {rows[0].n>0 && <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <Bars rows={rows} field="ndcg" label={'nDCG@'+run.k+' · 높을수록 좋음'} color="bg-blue-600"/>
      <Bars rows={rows} field="p95" label="p95 · 짧을수록 좋음" color="bg-teal-600"/>
    </div>}
    {run.sweep && <div className="bg-blue-50 p-3 rounded-lg leading-5">
      <p className="font-semibold">자동 탐색 · {run.limit?'p95 ≤ '+run.limit+' ms':'시간 제한 없음'}</p>
      {choice ? <>
        <p>추천 후보 · {winner.name} · 가중치 {choice.weights.join(' / ')} · 후보 {choice.rerankCandidates}건</p>
        <p>조건 내 nDCG가 가장 높고 동점이면 p95가 짧은 설정입니다. 별도 질문 세트로 재검증하세요.</p>
        <button className="mt-2 rounded-lg bg-blue-700 px-3 py-2 text-white" onClick={()=>{apply(choice);setApplied(true);}}>추천 설정 적용</button>
        {applied && <p role="status">Hybrid에 적용했습니다. 일반 비교에서 다시 실행하세요.</p>}
      </> : <p>추천 보류 · 모든 요청이 성공하고 시간 조건을 만족하는 0점 초과 후보가 필요합니다.</p>}
    </div>}
    {previous && <div className="border-t pt-3 leading-6">
      <h3 className="font-semibold">기준 실험 대비 변화</h3>
      {!diff.length && <p>질문과 정답, Top K, 반복 수가 같고 공통 전략이 있는 정상 완료 실험만 비교합니다.</p>}
      {diff.map(d=><p key={d.name} className="flex flex-wrap gap-x-3">
        <b>{d.name}</b>
        <span className={d.ndcg<0?'text-red-700':'text-slate-700'}>nDCG {signed(d.ndcg,4)} {d.ndcg<0 && '하락'}</span>
        <span className={d.p95>0?'text-amber-800':'text-slate-700'}>p95 {signed(d.p95,1)} ms</span>
      </p>)}
      <p>동일 이름의 전략을 비교합니다. 설정과 색인 변경 여부를 확인하세요.</p>
    </div>}
  </div>;
}

export function History({runs,active,show,baseline,select,clear}) {
  if (!runs.length) return null;
  const label = r=>new Date(r.startedAt).toLocaleTimeString('ko-KR')+' · '+r.source+' · Top '+r.k+' · '+(r.sweep?'탐색':'비교')+(r.stopped?' · 중지':r.samples.some(s=>s.error)?' · 실패':'');
  return <section className="bg-white p-4 border rounded-xl text-xs mb-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-semibold text-sm">실험 이력 · 최근 {runs.length}건</h2>
      <button className="underline text-slate-600 py-2" onClick={clear}>이력 지우기</button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {[['표시할 결과',active,show],['비교 기준',baseline,select]].map(([name,value,change],i)=>
        <label key={name} className="min-w-0">{name}
          <select className="w-full border p-2 mt-1 rounded-lg" value={value?.startedAt??''}
            onChange={e=>change(runs.find(r=>r.startedAt===e.target.value))}>
            {i===1 && <option value="">비교 안 함</option>}
            {runs.map(r=><option key={r.startedAt} value={r.startedAt} disabled={i===1 && r===active}>{label(r)}</option>)}
          </select>
        </label>)}
    </div>
    <p className="mt-2 text-slate-500">이 탭에서 최근 5건을 보관합니다. 새로고침하면 사라집니다. 결과 선택은 현재 설정에 영향을 주지 않습니다.</p>
  </section>;
}
