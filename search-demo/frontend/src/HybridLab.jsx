import { useText } from './locale';
import { Shift } from './Guide';
import { useId, useState } from 'react';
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

function summary(s,tr) {
  return [s.fusion === 'linear' ? 'Linear · Min-Max' : 'RRF k=' + s.rankConstant,
    s.weights.join(' / '), tr("분기 ", "Branch ") + s.branchCandidates, tr("후보 ", "Window ") + s.rerankCandidates,
    s.rerank ? tr("재정렬 ON", "Rerank ON") : tr("재정렬 OFF", "Rerank OFF")].join(' · ');
}

export function HybridControls({ settings: s, change, disabled, benchmark = false }) {
  const tr=useText();
  const [open, setOpen] = useState(false);
  const id=useId();
  const tips=[
    tr("RRF는 순위를 결합합니다. k가 작을수록 상위 순위의 영향이 커집니다.", "RRF combines ranks. A smaller k emphasizes top positions."),
    tr("Linear는 분기별 점수를 정규화합니다. 점수가 모두 같으면 차이를 구분하기 어렵습니다.", "Linear normalizes each branch. Equal scores give little separation."),
    tr("가중치를 높이면 해당 분기의 기여도가 커집니다. 분기별 상한을 늘리면 더 많은 후보가 결합에 참여할 수 있습니다.", "A higher weight gives a branch more influence. A deeper branch can contribute more candidates."),
    tr("결합 후 상한은 재정렬에 전달할 최대 문서 수입니다. 값을 높이면 추론 비용과 지연 시간이 늘어날 수 있습니다.", "The fused window caps reranking volume. A larger window can raise cost and latency."),
  ];
  const tip=(name,index)=><span role="tooltip" id={id+name} className="setting-tip">{tips[index]}</span>;
  const update = patch => change({ ...s, ...patch });
  return <section className="mb-4 rounded-xl border border-blue-200 bg-white text-slate-700 shadow-sm">
    <button type="button" className="flex gap-2 w-full items-center text-left p-3.5 flex-wrap" aria-expanded={open}
      onClick={() => setOpen(!open)}>
      <SlidersHorizontal size={17} className="text-blue-600" />
      <span className="text-sm font-semibold">{tr("하이브리드 실험실", "Hybrid settings")}</span>
      <span className="text-xs text-slate-500">{summary(s,tr)}</span>
      <span className="ml-auto text-xs text-blue-700 font-semibold">{open ? tr("접기", "Close") : tr("설정 열기", "Open settings")}</span>
    </button>
    {open && <fieldset disabled={disabled} className="border-t border-slate-100 p-4 min-w-0">
      <div className="flex flex-wrap gap-2 mb-4">
        {presets.map(([label, preset], i) => <button key={label} type="button" className={button}
          onClick={() => update(preset)}>{!i && <RotateCcw className="inline mr-1" size={12} />}{tr(label,['Default','Keyword first','Semantic first','Linear'][i])}</button>)}
      </div>
      <details className="mb-4 text-xs leading-6 text-slate-700">
        <summary className="cursor-pointer text-blue-700 font-semibold">{tr("설정별 영향 보기", "How each setting works")}</summary>
        {tips.map((text,i)=><p key={i}>{text}</p>)}
      </details>
      <div className="grid sm:grid-cols-2 gap-5 text-xs">
        <div>
          <div className="flex gap-3 mb-4">
            <label className="flex-1 relative">{tr("결합 방식", "Fusion")}
              <select aria-describedby={id+'fusion'} className={input} value={s.fusion} onChange={e => update({fusion:e.target.value})}>
                <option value="rrf">{tr("RRF · 순위", "RRF · rank")}</option><option value="linear">{tr("Linear · 점수", "Linear · score")}</option>
              </select>
              {tip('fusion',s.fusion==='rrf'?0:1)}
            </label>
            {s.fusion === 'rrf' ? <label className="flex-1 relative">{tr("순위 상수 k ·", "Rank constant k ·")} {s.rankConstant}
              <input aria-describedby={id+'rank'} type="range" min="1"  max="100" value={s.rankConstant} className="w-full mt-3 accent-blue-600"
                onChange={e => update({rankConstant:+e.target.value})} />
              {tip('rank',0)}
            </label> : <div className="flex-1 text-slate-500 self-end pb-1">{tr("각 분기 점수를 0~1로 정규화한 뒤 결합합니다.", "Normalize each branch to 0–1 before combining scores.")}</div>}
          </div>
          {[tr("제목", "Title"), tr("본문", "Body"), tr("의미", "Semantic")].map((name, i) => <label key={name} className="relative flex items-center gap-3 my-2.5">
            <span>{name}</span><input aria-describedby={id+'weight'+i} type="range" min="0.1"  max="5" step="0.1" value={s.weights[i]}
              className="flex-1 w-0 accent-blue-600" aria-label={name+tr(" 가중치", " weight")}
              onChange={e => update({weights:s.weights.map((v,j)=>j===i ? +e.target.value : v)})} />
            <span className="tabular-nums w-8 font-semibold">{s.weights[i].toFixed(1)}×</span>
            {tip('weight'+i,2)}
          </label>)}
        </div>
        <div className="p-3 bg-slate-50 rounded-lg">
          <div className="grid grid-cols-2 gap-3">
            {[['branchCandidates',tr("분기별 상한", "Branch limit"),[20,50,100,200]],['rerankCandidates',tr("결합 후 상한", "Fused window"),[10,20,50,100]]].map(([key,label,list]) =>
              <label className="relative" key={key}>{label}<select aria-describedby={id+key} className={input} value={s[key]} onChange={e=>update({[key]:+e.target.value})}>
                {list.map(n=><option key={n} value={n}>{n}{tr("건", "")}</option>)}</select>{tip(key,key==='branchCandidates'?2:3)}</label>)}
          </div>
          <label className="flex gap-2 items-center mt-4 font-semibold"><input type="checkbox" checked={s.rerank}
            onChange={e=>update({rerank:e.target.checked})} />{tr("Jina 재정렬", "Jina reranking")}</label>
          <p className="text-slate-600 leading-5 mt-2">{s.rerank ? tr("후보가 같으면 가중치를 바꿔도 재정렬 후 순위가 같을 수 있습니다.", "Identical candidates can produce the same reranked order after weight changes.") : tr("결합 점수만으로 정렬합니다. 의미 검색 임베딩은 실행됩니다.", "Sort by fusion score. Semantic embedding still runs.")}</p>
        </div>
      </div>
      <p className="text-xs text-blue-700 mt-3">{benchmark ? tr("설정은 검색 실험과 공유하며 다음 벤치마크의 Hybrid에만 적용됩니다.", "Shared with the search lab. Only the Hybrid strategy uses these settings in standard comparisons.") : tr("설정은 다음 검색부터 적용됩니다. 첫 결과 A를 만든 뒤 같은 검색어로 다시 검색하면 B와 비교합니다.", "Repeat the query to compare the next result B with the first result A.")}</p>
    </fieldset>}
  </section>;
}

function Run({ label, run, score }) {
  const tr=useText();
  return <div className="rounded-lg p-3 bg-slate-50 min-w-0">
    <div className="flex gap-2 items-center flex-wrap text-sm font-semibold">
      <span className="text-blue-700">{label}</span>
      <span>{run.elapsedMs} ms</span><span>{tr("후보", "Window ")} {run.rows}{tr("건", "")}</span>
      <span>nDCG@{run.k} {score == null ? '—' : score.toFixed(3)}</span>
    </div>
    <p className="text-xs mt-1 text-slate-600">{summary(run.settings,tr)}</p>
    <details className="mt-2 text-xs"><summary className="cursor-pointer">{tr("실행한 ES|QL", "Executed ES|QL")}</summary>
      <pre className="whitespace-pre-wrap break-all mt-2">{run.esql}{'\n'}params: {JSON.stringify([{ q: run.query }])}</pre>
    </details>
  </div>;
}

export function Experiment({ state, change }) {
  const tr=useText();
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
      <h2 className="text-sm font-semibold break-all mr-auto">{tr("실험 결과 ·", "Experiment ·")} {base.query}</h2>
      {current && <button className={button} onClick={()=>change({...state, base:current, current:null})}>{tr("B를 기준으로", "Use B as baseline")}</button>}
      <button className={button} onClick={download} title={tr("검색어, 문서 ID, 설정 및 평가 포함", "Includes query, document IDs, settings and ratings")}><Download size={13} className="inline mr-1"/>{tr("JSON 저장", "Save JSON")}</button>
    </div>
    <div className="grid sm:grid-cols-2 gap-2">
      <Run label={tr("A · 기준", "A · Baseline")} run={base} score={a}/>
      {current ? <Run label={tr("B · 최근", "B · Latest")} run={current} score={b}/> :
        <p className="text-sm p-3 rounded-lg border border-dashed text-slate-500">{tr("같은 검색어로 설정을 바꿔 검색하세요. 검색어나 반환 개수가 바뀌면 기준이 초기화됩니다.", "Change settings and repeat the query. Changing the query or depth resets the baseline.")}</p>}
    </div>
    <div className="text-xs text-slate-500 mt-3 leading-5">
      {current && <strong className="block text-blue-700">{tr("공통 문서", "Shared")} {overlap}{tr("건 · 새 문서", " · New")} {current.hits.length-overlap}{tr("건 · 제외", " · Removed")} {base.hits.length-overlap}{tr("건 · 소요 시간 변화", " · Time change")} {current.elapsedMs>base.elapsedMs?'+':''}{current.elapsedMs-base.elapsedMs} ms</strong>}
      {tr("서버에서 측정한 단일 검색 시간입니다. 후보는 제목 중복 제거 전 반환 행 수이며 과금량과 다릅니다.", "Time covers one server request. Candidate rows precede title deduplication. Billing may differ.")}
    </div>
    <details className="mt-3 border-t pt-3 text-sm" open={!!current}>
      <summary className="cursor-pointer font-semibold">{tr("순위 변화와 관련성 평가 ·", "Rank changes and relevance ·")} {rows.length-remaining}/{rows.length}</summary>
      <p className="text-xs my-2 text-slate-500">{!valid ? tr("문서 ID가 없어 비교할 수 없습니다.", "Missing document IDs prevent comparison.") :
        tr("두 결과에 나온 문서 ID의 합집합을 모두 채점하면 nDCG를 계산합니다. 모두 무관하면 점수를 표시하지 않습니다.", "Rate every pooled ID for nDCG. All-zero ratings give no score.")}</p>
      {rows.map(row=><div key={row.id} className="flex gap-2 items-center py-2 border-t border-slate-100">
        <span className="w-16 shrink-0 tabular-nums text-xs">{current && <div><Shift from={row.a} to={row.b}/></div>}{current ? (row.a ?? '–')+' → '+(row.b ?? '–') : 'A '+row.a}</span>
        <details className="flex-1 min-w-0 break-words"><summary className="cursor-pointer">{row.title || row.id}</summary>
          <p className="text-xs text-slate-500 my-2 break-all">{row.id}</p><p className="whitespace-pre-wrap text-xs">{row.content}</p>
        </details>
        <select className="text-xs border rounded-md p-1.5 bg-white" aria-label={row.id+tr(" 관련성", " relevance")} value={ratings.get(row.id) ?? ''} onChange={e=>grade(row.id,e.target.value)}>
          <option value="">{tr("미평가", "Unrated")}</option><option value="0">{tr("0 무관", "0 Irrelevant")}</option><option value="1">{tr("1 관련", "1 Relevant")}</option><option value="2">{tr("2 매우 관련", "2 Very relevant")}</option>
        </select>
      </div>)}
    </details>
  </section>;
}
