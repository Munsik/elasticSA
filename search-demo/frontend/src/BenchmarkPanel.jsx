import { useText, strategy, sourceName } from './locale';
import { useEffect, useRef, useState } from 'react';
import { Download, Play, Square, Upload } from 'lucide-react';
import { execute, grid, budget, strategies, summarize, validateSuite } from './benchmark';
import { History, Insights } from './Insights';
import { benchmarkSearch } from './api/search';
import { HybridControls } from './HybridLab';

const control = 'rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white hover:border-blue-500 disabled:opacity-50';
const format = n => n == null ? '—' : n.toFixed(3);
const ms = n => n == null ? '—' : Math.round(n)+' ms';

function save(result) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({...result, summary:summarize(result)}, null, 2)], {type:'application/json'}));
  a.download = 'search-benchmark.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
}

function Report({ result, busy, apply, previous }) {
  const tr=useText();
  const { samples, methods, suite, repeats, k, stopped } = result;
  const rows = summarize(result);
  const failures = samples.filter(s=>s.error);
  const n = rows[0].n;
  const best = Math.max(...rows.map(row=>row.ndcg ?? -1));
  const total = suite.length * repeats * methods.length;
  const unseen = suite.reduce((count,q,i)=>{
    const trials = samples.filter(s=>s.index===i && !s.error);
    if (!trials.length) return count;
    const seen = new Set(trials.flatMap(s=>s.titles));
    return count + q.relevant.filter(r=>!seen.has(r.title)).length;
  },0);
  const variant = methods.find(m=>m.name==='Hybrid')?.tuning;
  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden" aria-label={tr("벤치마크 결과", "Benchmark report")}>
    <div className="p-4 flex flex-wrap gap-3 items-center">
      <div className="mr-auto">
        <h2 className="font-semibold text-slate-900" role="status">{busy?tr("실행 중", "Running"):stopped?tr("중지됨", "Stopped"):failures.length?tr("일부 실패", "Partial failure"):tr("실행 완료", "Complete")} · {samples.length}/{total} {tr("요청", "requests")}</h2>
        <div className="text-xs text-slate-500 mt-1 break-all">{sourceName(result.source,tr)} · Top {k} {tr("· 공통 성공", "· Matched trials")} {n}/{suite.length*repeats}{tr("회", "")}</div>
      </div>
      <button className={control} disabled={busy || !samples.length} onClick={()=>save(result)}><Download className="inline mr-1" size={15}/>{tr("결과 JSON", "Export JSON")}</button>
    </div>
    <progress className="block w-full h-1 accent-blue-600" value={samples.length} max={total} aria-label={tr("완료 요청 수", "Completed requests")} />
    {!busy && <Insights run={result} rows={rows} apply={apply} previous={previous}/>}
    <div className="overflow-x-auto" tabIndex={0} aria-label={tr("전략별 수치", "Strategy metrics")}>
      <table className="w-full whitespace-nowrap text-right tabular-nums text-sm">
        <thead className="text-xs bg-slate-50 text-slate-600"><tr>
          {[tr("전략", "Strategy"), 'nDCG@'+k, 'MRR@'+k, 'Recall@'+k, 'p50', 'p95', tr("실패", "Failed")].map((h,i)=>
            <th key={h} className={'px-3 py-3 '+(!i?'sticky left-0 bg-slate-50 text-left':'')}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map(row=><tr key={row.name} className="border-t border-slate-100">
          <th className="sticky left-0 bg-white p-3 text-left">{strategy(row.name,tr)}</th>
          <td className={'p-3 '+(row.ndcg===best && best>0?'bg-blue-50 text-blue-800 font-bold':'')}>{format(row.ndcg)}</td>
          <td className="p-3">{format(row.mrr)}</td><td className="p-3">{format(row.recall)}</td>
          <td className="p-3">{ms(row.p50)}</td><td className="p-3">{ms(row.p95)}</td>
          <td className={'p-3 '+(row.failed?'text-red-700 font-bold':'')}>{row.failed}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="px-4 py-3 text-xs text-slate-600 leading-5 space-y-1">
      {variant && <p>{tr("실행한 Hybrid ·", "Hybrid run ·")} {variant.fusion.toUpperCase()} {variant.fusion==='rrf' && 'k='+variant.rankConstant} {tr("· 가중치", "· Weights")} {variant.weights.join(' / ')} {tr("· 분기", "· Branch")} {variant.branchCandidates} {tr("· 후보", "· Window")} {variant.rerankCandidates} {tr("· 재정렬", "· Rerank")} {variant.rerank?'ON':'OFF'}</p>}
      {failures.length>0 && <p className="text-red-700" role="alert">{failures.length}{tr("건 실패 · 비교에서 같은 질의와 회차의 모든 전략을 제외했습니다. 아래에서 오류를 확인하세요.", " failed. All strategies in the affected trials were excluded. See details below.")}</p>}
      {!busy && !!n && unseen>0 && <p className="text-amber-800">{tr("해당 질문의 결과에 한 번도 등장하지 않은 정답 항목이", "Unretrieved judgments across queries ·")} {unseen}{tr("개입니다. 데이터와 정답 제목이 일치하는지 확인하세요.", " items. Check the indexed titles.")}</p>}
      {n<20 && <p className="text-amber-800">{tr("전략별 공통 표본이 20개 미만입니다. p95는 최댓값에 가까우므로 참고용으로만 보세요.", "Fewer than 20 paired samples. The p95 is close to the maximum.")}</p>}
      <p className="sm:hidden">{tr("표를 옆으로 밀어 지연 시간과 실패 수를 확인하세요.", "Scroll sideways for latency and failures.")}</p>
      <details><summary className="cursor-pointer font-semibold">{tr("지표 읽는 법", "Reading the metrics")}</summary>
        <p>{tr("nDCG는 관련성이 높은 문서가 앞에 오는지, MRR은 첫 정답이 얼마나 빨리 나오는지, Recall은 등록한 정답 중 몇 개를 찾았는지 보여줍니다. 1에 가까울수록 좋습니다. 정답 목록에 없는 제목은 0점입니다.", "nDCG rewards highly relevant results near the top. MRR measures the first relevant rank. Recall measures the share of known answers retrieved. Higher is better. Unlisted titles score zero.")}</p>
        <p>{tr("시간은 브라우저에서 측정한 요청 왕복 시간입니다. 최초 요청과 캐시 영향도 포함합니다. 95%의 요청이 p95 이내에 끝납니다. 빠를수록 좋습니다.", "Browser round-trip time includes cold requests and cache effects. 95% of measured requests finish within p95. Lower is better.")}</p>
      </details>
    </div>
    <div className="p-4 border-t">
      <h3 className="text-sm font-semibold mb-2">{tr("질의별 결과와 정답 순위", "Results and ranks by query")}</h3>
      {suite.map((q,i)=>{
        const trials = samples.filter(s=>s.index===i);
        return <details key={q.query} className="border-t py-2 text-sm">
          <summary className="cursor-pointer break-words">{q.query} <span className="text-xs text-slate-500">· {trials.length}/{methods.length*repeats}{tr("건", "")}</span>
            {trials.some(t=>t.error) && <span className="ml-2 text-red-700">{tr("실패", "Failed")}</span>}</summary>
          <p className="text-xs my-2 text-slate-600 break-all">{tr("정답 ·", "Expected ·")} {q.relevant.map(r=>r.title+' ('+r.grade+tr("점)", ")")).join(' · ')}</p>
          {trials.map(t=><details key={t.round+t.name} className="bg-slate-50 p-2 rounded-md my-1">
            <summary className="cursor-pointer text-xs">{t.round+1}{tr("회 ·", " · ")} {strategy(t.name,tr)} · {t.error || 'nDCG '+format(t.ndcg)+' · '+ms(t.ms)+' · '+t.titles.length+tr("건", "")}</summary>
            <ol className="list-decimal pl-6 pt-2">{t.titles?.map((title,j)=>{
              const grade=q.relevant.find(r=>r.title===title)?.grade;
              return <li className={'break-all '+(grade?'text-blue-800 font-semibold':'text-slate-600')} key={j}>{title} {grade && '· '+grade+tr("점", "")}</li>;
            })}</ol>
          </details>)}
        </details>;
      })}
    </div>
  </section>;
}

export default function Benchmark({ present, tuning, setTuning, busy, setBusy }) {
  const tr=useText();
  const [suite,setSuite]=useState([]);
  const [source,setSource]=useState('');
  const [selected,setSelected]=useState(['BM25','Vector','RRF','Hybrid']);
  const [k,setK]=useState(10);
  const [repeats,setRepeats]=useState(1);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [reading,setReading]=useState(true);
  const controller = useRef(null);
  const file = useRef(null);
  const all = strategies(tuning);
  const [sweep,setSweep]=useState(false);
  const [limit,setLimit]=useState('');
  const [runs,setRuns]=useState([]);
  const [baseline,setBaseline]=useState(null);
  const invalid = sweep && limit!=='' && (!Number.isInteger(+limit) || +limit<1 || +limit>60000);
  const methods = sweep ? grid(tuning) : all.filter(m=>selected.includes(m.name));
  const count = suite.length*repeats;
  const {requests:total,semantic,candidates} = budget(methods,count);

  async function load(input) {
    setReading(true);
    setError('');
    try {
      if (input?.size > 512000) throw Error(tr("500KB 이하의 JSON 파일을 선택하세요.", "Select a JSON file up to 500 KB."));
      const data = input ? JSON.parse(await input.text()) : await (await fetch('/benchmark.ko.json')).json();
      setSuite(validateSuite(data));
      setSource(input?.name || '데모 정답 세트');
    } catch (err) {
      setSuite([]);
      setSource(tr("정답 세트 없음", "No judgments"));
      setError(err instanceof SyntaxError ? tr("JSON 형식을 확인하세요. 예제 파일을 내려받아 수정할 수 있습니다.", "Invalid JSON. Download the example to check the format.") : tr(err.message,'Check the file size, query count (1–50), unique titles and grades (1 or 2).'));
    } finally { setReading(false); }
  }
  useEffect(()=>{ load(); return ()=>controller.current?.abort(); },[]);

  async function start() {
    if (busy || !total || reading || invalid) return;
    const run = new AbortController();
    controller.current=run;
    const config = { suite, methods, repeats, k, source, sweep, limit:sweep?Number(limit):0, startedAt:new Date().toISOString() };
    setError('');
    setBusy(true);
    setResult({...config,samples:[]});
    try {
      const next = await execute(config,benchmarkSearch,run.signal,samples=>setResult({...config,samples}));
      setResult(next);
      const history = [next,...runs].slice(0,5);
      setRuns(history);
      setBaseline(history.includes(baseline) ? baseline : runs[0]);
    } catch { setError(tr("실행을 마치지 못했습니다. 설정과 백엔드 상태를 확인하세요.", "Run interrupted. Check the configuration and backend.")); }
    finally { setBusy(false); }
  }

  const showcase=present && result && !busy;
  return <div className={showcase?'mx-auto max-w-5xl':'grid grid-cols-1 lg:grid-cols-[20rem_minmax(0,1fr)] gap-5 items-start text-slate-800'}>
    <section hidden={!!showcase} className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
      <fieldset disabled={busy || reading} className="min-w-0 space-y-4">
        <legend className="font-semibold text-base">{tr("평가 설정", "Benchmark setup")}</legend>
        <div className="mt-3">
          <p className="text-sm font-semibold break-all">{sourceName(source,tr)} · {suite.length}{tr("개 질문", " queries")}</p>
          <div className="flex flex-wrap gap-2 mt-2 items-center">
            <input ref={file} className="hidden" type="file" accept=".json" onChange={e=>{const f=e.target.files[0]; if(f) load(f); e.target.value='';}}/>
            <button className={control} onClick={()=>file.current.click()}><Upload className="inline mr-1" size={14}/>{tr("JSON 불러오기", "Import JSON")}</button>
            <a className="text-xs text-blue-700 underline" download href="/benchmark.ko.json">{tr("예제 받기", "Example")}</a>
            {source!=='데모 정답 세트' && <button className="text-xs underline" onClick={()=>load()}>{tr("데모 복원", "Restore demo")}</button>}
          </div>
          <details className="mt-2 text-xs"><summary className="cursor-pointer">{tr("질문과 정답 확인", "Review queries and judgments")}</summary>
            {suite.map(q=><div className="mt-2 break-all" key={q.query}><b>{q.query}</b>
              {q.relevant.map(r=><p className="text-slate-500" key={r.title}>{r.grade}{tr("점 ·", " ·")} {r.title}</p>)}</div>)}
          </details>
        </div>
        <div className="border-t pt-3">
          <label className="flex gap-2 font-semibold text-sm py-2">
            <input type="checkbox" checked={sweep} onChange={e=>setSweep(e.target.checked)}/>{tr("Hybrid 자동 탐색", "Hybrid auto-tuning")}
          </label>
          {sweep ? <div className="space-y-2 text-xs leading-5">
            <p>{tr("현재 설정과 균등·키워드·의미 가중치를 후보 수 두 가지로 비교합니다. 결합 방식과 재정렬 여부는 고정합니다.", "Test equal, lexical and semantic weights at two window sizes alongside the current settings. Fusion and reranking stay fixed.")}</p>
            <details><summary className="cursor-pointer">{methods.length}{tr("개 설정 미리 보기", " configurations")}</summary>
              {methods.map(m=><p key={m.name}>{strategy(m.name,tr)} · {m.tuning.weights.join(' / ')} · {m.tuning.rerankCandidates}{tr("건", "")}</p>)}
            </details>
            <label className="block">{tr("p95 상한 (ms)", "p95 ceiling (ms)")}
              <input type="number" min="1" max="60000" placeholder={tr("제한 없음", "No limit")} className={control+' w-full'} value={limit} onChange={e=>setLimit(e.target.value)}/>
            </label>
            {invalid && <p role="alert">{tr("1~60000 사이의 정수를 입력하세요.", "Enter a whole number from 1 to 60000.")}</p>}
          </div> : <>
          <h3 className="text-sm font-semibold mb-2">{tr("비교 전략", "Strategies")}</h3>
          {all.map((m,i)=><label key={m.name} className="flex items-center gap-2 py-1.5 text-sm">
            <input type="checkbox" checked={selected.includes(m.name)} onChange={e=>setSelected(e.target.checked?[...selected,m.name]:selected.filter(n=>n!==m.name))}/>
            {m.name}<span className="text-xs text-slate-500">{[tr("키워드", "Keyword"),tr("의미 검색", "Semantic"),tr("기본 RRF · 재정렬 없음", "Default RRF without reranking"),tr("직접 조정", "Custom")][i]}</span></label>)}
          </>}
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label>{tr("평가 깊이", "Depth")}<select className={control+' w-full mt-1'} value={k} onChange={e=>setK(+e.target.value)}>
            {[5,10].map(n=><option key={n} value={n}>Top {n}</option>)}</select></label>
          <label>{tr("반복 횟수", "Repeats")}<select className={control+' w-full mt-1'} value={repeats} onChange={e=>setRepeats(+e.target.value)}>
            {[1,2,3,5].map(n=><option key={n} value={n}>{n}{tr("회", "")}</option>)}</select></label>
        </div>
      </fieldset>
      <div className="mt-4 rounded-lg bg-blue-50 p-3 text-sm">
        <b>{tr("검색", "Searches")} {total}{tr("회", "")}</b> {tr("· 의미 검색", "· Semantic")} {semantic}{tr("회 · 재정렬 최대", " · Max reranked")} {candidates}{tr("건", "")}
        <p className="text-xs text-slate-600 mt-1">{tr("순차 실행합니다. 임베딩과 재정렬에는 비용이 발생할 수 있습니다.", "Sequential requests. Embeddings and reranking may incur charges.")}</p>
      </div>
      {result && !busy && <p className="text-xs mt-2 text-slate-600">{tr("중요한 결과는 JSON으로 저장하세요. 질문과 결과 제목이 포함됩니다.", "Exports contain query text and result titles. Save important runs before reloading.")}</p>}
      {error && <p className="text-red-700 text-sm mt-3" role="alert">{error}</p>}
      {busy ? <button className={control+' w-full mt-3 text-red-700'} onClick={()=>controller.current.abort()}><Square className="inline mr-2" size={15}/>{tr("실행 중지", "Stop run")}</button> :
        <button disabled={!total || reading || invalid} className="mt-3 w-full rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 py-3 text-sm font-semibold text-white" onClick={start}>
          <Play size={15} className="inline mr-2"/>{reading?tr("읽는 중…", "Loading…"):!suite.length?tr("정답 세트를 불러오세요", "Load judgments"):total?tr("벤치마크 실행", "Run benchmark"):tr("전략을 선택하세요", "Select a strategy")}</button>}
    </section>
    <div className="min-w-0">
      {!present && (sweep || selected.includes('Hybrid')) && <HybridControls benchmark settings={tuning} change={setTuning} disabled={busy}/>}
      {!busy && !present && <History runs={runs} active={result} baseline={baseline} select={setBaseline}
        show={r=>{setResult(r);if (r===baseline) setBaseline(null);}}
        clear={()=>{setRuns([]);setBaseline(null);setResult(null);}}/>}
      {result ? <Report key={result.startedAt} result={result} busy={busy} previous={baseline}
        apply={present?null:v=>{setTuning(v);setSweep(false);setSelected(['BM25','Vector','RRF','Hybrid']);}}/> :
        <div className="p-6 rounded-xl bg-white border border-slate-200">
          <p className="text-xs font-semibold text-blue-700">{tr("시작 가이드", "Getting started")}</p>
          <h2 className="text-xl font-semibold mt-2 mb-4">{tr("어떤 검색 방식이 정답을 더 빨리 찾을까요?", "Which method finds the best answers fastest?")}</h2>
          <ol className="list-decimal pl-5 space-y-2 text-sm leading-6">
            <li>{tr("데모 데이터를 색인한 뒤 질문과 정답 제목을 확인하세요.", "Index the demo data and review the expected titles.")}</li>
            <li>{tr("재정렬 효과만 비교하려면 Hybrid를 기본값으로 두고 RRF와 비교하세요.", "Compare default Hybrid with RRF to isolate reranking.")}</li>
            <li>{tr("실행 후 질의별 순위를 펼쳐 누락된 정답과 지연 시간을 확인하세요.", "Expand individual queries to inspect misses and latency.")}</li>
          </ol>
          <p className="mt-5 text-sm text-slate-600">{tr("데모 정답은 예시입니다. 제목이 정확히 일치해야 하며 본문 품질을 판정하지 않습니다. 외부 데이터는 예제와 같은 JSON 형식으로 준비하세요.", "The sample uses exact title matches and does not judge document bodies. Follow the example JSON format for custom data.")}</p>
        </div>}
    </div>
  </div>;
}
