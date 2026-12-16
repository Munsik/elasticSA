import { useState } from 'react';
import { Download, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { defaults, compare, exportRun } from './experiment';

const presets = [
  ['기본', defaults],
  ['키워드 중심', { weights: [2, 1.5, 0.5] }],
  ['의미 중심', { weights: [0.5, 1, 2] }],
  ['Linear', { fusion: 'linear' }],
];
const button = 'px-3 py-2.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-blue-50 disabled:opacity-50';
const input = 'rounded-md bg-slate-50 border border-slate-200 p-1.5 text-sm w-full mt-1 text-slate-900';

function summary(s) {
  return [s.fusion === 'linear' ? 'Linear · Min-Max' : 'RRF k=' + s.rankConstant,
    s.weights.join(' / '), '분기 ' + s.branchCandidates, '후보 ' + s.rerankCandidates,
    s.rerank ? '재정렬 ON' : '재정렬 OFF'].join(' · ');
}

export function HybridControls({ settings: s, change, disabled, benchmark = false }) {
  const [open, setOpen] = useState(false);
  const update = patch => change({ ...s, ...patch });
  return <section className="mb-4 rounded-xl border border-blue-200 bg-white text-slate-700 shadow-sm">
    <button type="button" className="flex gap-2 w-full items-center text-left p-3.5 flex-wrap" aria-expanded={open}
      onClick={() => setOpen(!open)}>
      <SlidersHorizontal size={17} className="text-blue-600" />
      <span className="text-sm font-semibold">하이브리드 실험실</span>
      <span className="text-xs text-slate-500">{summary(s)}</span>
      <span className="ml-auto text-xs text-blue-700 font-semibold">{open ? '접기' : '설정 열기'}</span>
    </button>
    {open && <fieldset disabled={disabled} className="border-t border-slate-100 p-4 min-w-0">
      <div className="flex flex-wrap gap-2 mb-4">
        {presets.map(([label, preset], i) => <button key={label} type="button" className={button}
          onClick={() => update(preset)}>{!i && <RotateCcw className="inline mr-1" size={12} />}{label}</button>)}
      </div>
      <div className="grid sm:grid-cols-2 gap-5 text-xs">
        <div>
          <div className="flex gap-3 mb-4">
            <label className="flex-1">결합 방식
              <select className={input} value={s.fusion} onChange={e => update({fusion:e.target.value})}>
                <option value="rrf">RRF · 순위</option><option value="linear">Linear · 점수</option>
              </select>
            </label>
            {s.fusion === 'rrf' ? <label className="flex-1">순위 상수 k · {s.rankConstant}
              <input type="range" min="1" max="100" value={s.rankConstant} className="w-full mt-3 accent-blue-600"
                onChange={e => update({rankConstant:+e.target.value})} />
            </label> : <div className="flex-1 text-slate-500 self-end pb-1">각 분기 점수를 0~1로 정규화한 뒤 결합합니다.</div>}
          </div>
          {['제목', '본문', '의미'].map((name, i) => <label key={name} className="flex items-center gap-3 my-2.5">
            <span>{name}</span><input type="range" min="0.1" max="5" step="0.1" value={s.weights[i]}
              className="flex-1 w-0 accent-blue-600" aria-label={name+' 가중치'}
              onChange={e => update({weights:s.weights.map((v,j)=>j===i ? +e.target.value : v)})} />
            <span className="tabular-nums w-8 font-semibold">{s.weights[i].toFixed(1)}×</span>
          </label>)}
        </div>
        <div className="p-3 bg-slate-50 rounded-lg">
          <div className="grid grid-cols-2 gap-3">
            {[['branchCandidates','분기별 상한',[20,50,100,200]],['rerankCandidates','결합 후 상한',[10,20,50,100]]].map(([key,label,list]) =>
              <label key={key}>{label}<select className={input} value={s[key]} onChange={e=>update({[key]:+e.target.value})}>
                {list.map(n=><option key={n} value={n}>{n}건</option>)}</select></label>)}
          </div>
          <label className="flex gap-2 items-center mt-4 font-semibold"><input type="checkbox" checked={s.rerank}
            onChange={e=>update({rerank:e.target.checked})} />Jina 재정렬</label>
          <p className="text-slate-600 leading-5 mt-2">{s.rerank ? '후보가 같으면 가중치를 바꿔도 재정렬 후 순위가 같을 수 있습니다.' : '결합 점수만으로 정렬합니다. 의미 검색 임베딩은 실행됩니다.'}</p>
        </div>
      </div>
      <p className="text-xs text-blue-700 mt-3">{benchmark ? '설정은 검색 실험과 공유하며 다음 벤치마크의 Hybrid에만 적용됩니다.' : '설정은 다음 검색부터 적용됩니다. 첫 결과 A를 만든 뒤 같은 검색어로 다시 검색하면 B와 비교합니다.'}</p>
    </fieldset>}
  </section>;
}

function Run({ label, run, score }) {
  return <div className="rounded-lg p-3 bg-slate-50 min-w-0">
    <div className="flex gap-2 items-center flex-wrap text-sm font-semibold">
      <span className="text-blue-700">{label}</span>
      <span>{run.elapsedMs} ms</span><span>후보 {run.rows}건</span>
      <span>nDCG@{run.k} {score == null ? '—' : score.toFixed(3)}</span>
    </div>
    <p className="text-xs mt-1 text-slate-600">{summary(run.settings)}</p>
    <details className="mt-2 text-xs"><summary className="cursor-pointer">실행한 ES|QL</summary>
      <pre className="whitespace-pre-wrap break-all mt-2">{run.esql}{'\n'}params: {JSON.stringify([{ q: run.query }])}</pre>
    </details>
  </div>;
}

export function Experiment({ state, change }) {
  const { base, current, ratings } = state;
  const { rows, remaining, valid, overlap, a, b } = compare(state);
  const grade = (id, value) => {
    const next = new Map(ratings);
    if (value === '') next.delete(id);
    else next.set(id, +value);
    change({ ...state, ratings: next });
  };
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(exportRun(state), null, 2)], { type:'application/json' }));
    link.download = 'hybrid-experiment.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return <section className="rounded-xl border border-slate-200 p-4 mb-5 bg-white text-slate-800">
    <div className="flex items-center gap-2 flex-wrap mb-3">
      <h2 className="text-sm font-semibold break-all mr-auto">실험 결과 · {base.query}</h2>
      {current && <button className={button} onClick={()=>change({...state, base:current, current:null})}>B를 기준으로</button>}
      <button className={button} onClick={download} title="검색어, 문서 ID, 설정 및 평가 포함"><Download size={13} className="inline mr-1"/>JSON 저장</button>
    </div>
    <div className="grid sm:grid-cols-2 gap-2">
      <Run label="A · 기준" run={base} score={a}/>
      {current ? <Run label="B · 최근" run={current} score={b}/> :
        <p className="text-sm p-3 rounded-lg border border-dashed text-slate-500">같은 검색어로 설정을 바꿔 검색하세요. 검색어나 반환 개수가 바뀌면 기준이 초기화됩니다.</p>}
    </div>
    <div className="text-xs text-slate-500 mt-3 leading-5">
      {current && <strong className="block text-blue-700">공통 문서 {overlap}건 · 새 문서 {current.hits.length-overlap}건 · 제외 {base.hits.length-overlap}건 · 소요 시간 변화 {current.elapsedMs>base.elapsedMs?'+':''}{current.elapsedMs-base.elapsedMs} ms</strong>}
      서버에서 측정한 단일 검색 시간입니다. 후보는 제목 중복 제거 전 반환 행 수이며 과금량과 다릅니다.
    </div>
    <details className="mt-3 border-t pt-3 text-sm" open={!!current}>
      <summary className="cursor-pointer font-semibold">순위 변화와 관련성 평가 · {rows.length-remaining}/{rows.length}</summary>
      <p className="text-xs my-2 text-slate-500">{!valid ? '문서 ID가 없어 비교할 수 없습니다.' :
        '두 결과에 나온 문서 ID의 합집합을 모두 채점하면 nDCG를 계산합니다. 모두 무관하면 점수를 표시하지 않습니다.'}</p>
      {rows.map(row=><div key={row.id} className="flex gap-2 items-center py-2 border-t border-slate-100">
        <span className="w-16 shrink-0 tabular-nums text-xs">{current ? (row.a ?? '–')+' → '+(row.b ?? '–') : 'A '+row.a}</span>
        <details className="flex-1 min-w-0 break-words"><summary className="cursor-pointer">{row.title || row.id}</summary>
          <p className="text-xs text-slate-500 my-2 break-all">{row.id}</p><p className="whitespace-pre-wrap text-xs">{row.content}</p>
        </details>
        <select className="text-xs border rounded-md p-1.5 bg-white" aria-label={row.id+' 관련성'} value={ratings.get(row.id) ?? ''} onChange={e=>grade(row.id,e.target.value)}>
          <option value="">미평가</option><option value="0">0 무관</option><option value="1">1 관련</option><option value="2">2 매우 관련</option>
        </select>
      </div>)}
    </details>
  </section>;
}
