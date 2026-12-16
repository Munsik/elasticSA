// Titles match the demo's collapse key.
export function validateSuite(data) {
  if (!Array.isArray(data) || !data.length || data.length > 50) throw Error('질의는 1~50개로 구성하세요.');
  const seen = new Set();
  return data.map((item, i) => {
    const query = typeof item?.query === 'string' && item.query.trim();
    if (!query || query.length > 500 || seen.has(query)) throw Error(`${i+1}번째 질문이 비어 있거나 너무 길거나 중복됩니다.`);
    seen.add(query);
    const labels = item.relevant;
    if (!Array.isArray(labels) || !labels.length || labels.length > 100)
      throw Error(`${i+1}번째 질문에 정답 제목을 1~100개 지정하세요.`);
    const titles = new Set();
    const relevant = labels.map(entry => {
      const title = typeof entry?.title === 'string' && entry.title.trim();
      if (!title || title.length > 512 || titles.has(title) || ![1,2].includes(entry.grade))
        throw Error(`${i+1}번째 질문의 제목 중복, 누락 또는 등급(1, 2)을 확인하세요.`);
      titles.add(title);
      return { title, grade: entry.grade };
    });
    return { query, relevant };
  });
}

export function strategies(settings) {
  return [
    { name: 'BM25', searchType: 'lexical' },
    { name: 'Vector', searchType: 'vector' },
    { name: 'RRF', searchType: 'hybrid', tuning: { ...settings, fusion: 'rrf',
      weights: [1,1,1], rankConstant: 60, branchCandidates: 100, rerankCandidates: 50, rerank: false } },
    { name: 'Hybrid', searchType: 'hybrid', tuning: { ...settings } },
  ];
}

export function score(relevant, titles, k) {
  const grades = new Map(relevant.map(r => [r.title,r.grade]));
  const ranked = new Set();
  const gains = titles.slice(0,k).map(title => {
    if (ranked.has(title)) return 0;
    ranked.add(title);
    return grades.get(title) ?? 0;
  });
  const dcg = list => list.slice(0,k).reduce((sum,g,i) => sum + (2**g-1)/Math.log2(i+2), 0);
  const ideal = dcg([...grades.values()].sort((a,b)=>b-a));
  const first = gains.findIndex(Boolean);
  return { ndcg: dcg(gains)/ideal, rr: first < 0 ? 0 : 1/(first+1),
    recall: gains.filter(Boolean).length/grades.size };
}

export function plan(suite, methods, repeats) {
  const queue = [];
  for (let round=0; round<repeats; round++) {
    suite.forEach((_, index) => {
      for (let offset=0; offset<methods.length; offset++) {
        const method = methods[(offset + index + round) % methods.length];
        queue.push({ round, index, method });
      }
    });
  }
  return queue;
}

export async function execute(config, request, signal, progress = () => {}) {
  const { suite, methods, repeats, k } = config;
  const samples = [];
  const queue = plan(suite,methods,repeats);
  for (const {round,index,method} of queue) {
    if (signal.aborted) break;
    const { query, relevant } = suite[index];
    const sample = { round, index, name:method.name };
    const start = performance.now();
    try {
      const result = await request({ query, size:k, searchType:method.searchType, ...method.tuning },signal);
      if (signal.aborted) break;
      const ms = performance.now() - start;
      if (!Array.isArray(result?.hits) || result.hits.some(hit=>typeof hit?.title !== 'string'))
        throw Error('검색 결과의 제목을 확인하세요.');
      const titles = result.hits.slice(0,k).map(hit=>hit.title);
      samples.push({ ...sample, ms, titles, ...score(relevant,titles,k) });
    } catch (err) {
      if (signal.aborted) break;
      samples.push({ ...sample, error: err.response?.status ? 'HTTP '+err.response.status :
        err.name === 'TimeoutError' || err.code === 'ECONNABORTED' ? '시간 초과' : '응답 확인 필요' });
    }
    progress(samples.slice());
  }
  return { ...config, samples, stopped: samples.length < queue.length };
}

// Compare only paired trials. A missing request must never improve a strategy's mean.
export function summarize({samples,methods}) {
  const groups = new Map();
  for (const sample of samples) {
    const key = sample.index + '/' + sample.round;
    if (!groups.has(key)) groups.set(key,new Map());
    if (!sample.error) groups.get(key).set(sample.name,sample);
  }
  const paired = [...groups.values()].filter(group => methods.every(m=>group.has(m.name)));
  return methods.map(({name}) => {
    const rows = paired.map(group=>group.get(name));
    const times = rows.map(r=>r.ms).sort((a,b)=>a-b);
    const avg = field => rows.length ? rows.reduce((n,r)=>n+r[field],0)/rows.length : null;
    const percentile = p => times[Math.ceil(times.length*p)-1] ?? null;
    return { name, n:rows.length, failed:samples.filter(s=>s.name===name && s.error).length,
      ndcg:avg('ndcg'), mrr:avg('rr'), recall:avg('recall'), p50:percentile(.5), p95:percentile(.95) };
  });
}

// Keep the current configuration as the control. Vary only weights and window.
export function grid(settings) {
  const methods = [strategies(settings).at(-1)];
  const windows = settings.rerankCandidates === 20 ? [20,50] : [settings.rerankCandidates,20];
  for (const [label, weights] of [['균등',[1,1,1]],['키워드',[2,1.5,.5]],['의미',[.5,1,2]]]) {
    for (const size of windows) {
      if (size === settings.rerankCandidates && weights.every((v,i)=>v===settings.weights[i])) continue;
      methods.push({name:label+' '+size,searchType:'hybrid',
        tuning:{...settings,weights,rerankCandidates:size}});
    }
  }
  return methods;
}

export function budget(methods, trials) {
  return {
    requests: trials * methods.length,
    semantic: trials * methods.filter(m=>m.searchType!=='lexical').length,
    candidates: trials * methods.reduce((sum,m)=>sum+(m.tuning?.rerank?m.tuning.rerankCandidates:0),0),
  };
}

export function complete(run) {
  return !!run && !run.stopped && run.samples.length===run.suite.length*run.repeats*run.methods.length
    && run.samples.every(s=>!s.error);
}

export function recommend(run, rows=summarize(run)) {
  if (!run.sweep || !complete(run)) return null;
  const best = rows.filter(r=>r.ndcg>0 && (!run.limit || r.p95<=run.limit))
    .sort((a,b)=>b.ndcg-a.ndcg || a.p95-b.p95)[0];
  return best && run.methods.find(m=>m.name===best.name);
}

export function changes(run, previous) {
  if (!complete(run) || !complete(previous) || run.k!==previous.k || run.repeats!==previous.repeats
    || JSON.stringify(run.suite)!==JSON.stringify(previous.suite)) return [];
  const before = summarize(previous);
  return summarize(run).flatMap(row=>{
    const prior = before.find(r=>r.name===row.name);
    return prior ? [{name:row.name,ndcg:row.ndcg-prior.ndcg,p95:row.p95-prior.p95}] : [];
  });
}
