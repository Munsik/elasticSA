export const defaults = {
  fusion: 'rrf', weights: [1, 1, 1], rankConstant: 60,
  branchCandidates: 100, rerank: true, rerankCandidates: 50,
};

export function snapshot(query, k, response) {
  if (!response.experiment) return null;
  return { query: query.trim(), k, ...response.experiment,
    hits: response.hits.map(({ id, title, content }) => ({ id, title, content })) };
}

export function record(previous, run) {
  if (!run) return null;
  if (!previous || previous.base.query !== run.query || previous.base.k !== run.k) {
    return { base: run, current: null, ratings: new Map() };
  }
  return { ...previous, current: run };
}

export function compare({ base, current, ratings }) {
  const docs = new Map();
  for (const [run, key] of [[current, 'b'], [base, 'a']]) {
    run?.hits.forEach((hit, i) => {
      if (!hit.id) return;
      docs.set(hit.id, { ...hit, ...docs.get(hit.id), [key]: i + 1 });
    });
  }
  const rows = [...docs.values()];
  const remaining = rows.filter(row => !ratings.has(row.id)).length;
  const dcg = scores => scores.slice(0, base.k).reduce((sum, score, i) =>
    sum + (2 ** score - 1) / Math.log2(i + 2), 0);
  const valid = [base, current].every(run => !run || run.hits.every(h => h.id));
  const ideal = !valid || remaining ? 0 : dcg(rows.map(r => ratings.get(r.id)).sort((a,b) => b-a));
  const metric = run => run && ideal ? dcg(run.hits.map(h => ratings.get(h.id))) / ideal : null;
  return { rows, remaining, valid, a: metric(base), b: metric(current),
    overlap: rows.filter(r => r.a && r.b).length };
}

export function exportRun(state) {
  const { rows, a, b } = compare(state);
  const clean = run => run && { ...run, hits: run.hits.map(({id}) => id) };
  return { base: clean(state.base), current: clean(state.current),
    metric: 'pooled nDCG@' + state.base.k, a, b,
    ratings: rows.map(({id}) => ({id, grade: state.ratings.get(id) ?? null})) };
}
