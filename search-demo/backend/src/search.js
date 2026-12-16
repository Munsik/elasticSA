const fields = ['title', 'content_text', 'category', 'department', 'author', 'status', 'created_at'];
const windows = [10, 20, 50, 100];

export function options(body) {
  const { query, index = 'enterprise-knowledge', size = 10, searchType = 'hybrid',
    rerankCandidates = 50, fusion = 'rrf', weights = [1, 1, 1],
    rankConstant = 60, branchCandidates = 100, rerank = true } = body ?? {};
  if (typeof query !== 'string' || !query.trim()) throw new Error('검색어(query)는 필수입니다.');
  if (typeof index !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(index)) throw new Error('단일 인덱스를 지정하세요.');
  if (!['lexical', 'vector', 'hybrid'].includes(searchType)) throw new Error('지원하지 않는 검색 방식입니다.');
  if (!Number.isInteger(size) || size < 1 || size > 100) throw new Error('size: 1–100');
  if (!windows.includes(rerankCandidates)) throw new Error('rerankCandidates: 10, 20, 50, 100');
  if (!['rrf', 'linear'].includes(fusion)) throw new Error('fusion: rrf, linear');
  if (typeof rerank !== 'boolean') throw new Error('rerank: true or false');
  if (!Array.isArray(weights) || weights.length !== 3 ||
      !weights.every(w => Number.isFinite(w) && w >= 0.1 && w <= 5)) {
    throw new Error('제목, 본문, 의미 가중치는 각각 0.1~5 사이의 숫자여야 합니다.');
  }
  if (!Number.isInteger(rankConstant) || rankConstant < 1 || rankConstant > 100) {
    throw new Error('rankConstant: 1–100');
  }
  if (![20, 50, 100, 200].includes(branchCandidates)) throw new Error('branchCandidates: 20, 50, 100, 200');
  return { query: query.trim(), index, size, searchType, fusion, weights, rankConstant,
    branchCandidates, rerank, rerankCandidates: Math.max(size, rerankCandidates) };
}

export function dsl({ query, index, size, searchType }) {
  const lexical = searchType === 'lexical';
  const request = {
    index, size, _source: fields, track_total_hits: false,
    collapse: { field: 'title.keyword' },
    query: lexical ? {
      multi_match: { query, fields: ['title^2', 'content_text'], fuzziness: 'AUTO', type: 'best_fields' },
    } : { match: { content: query } },
    aggs: { categories: { terms: { field: 'category', size: 8 } } },
  };
  if (lexical) {
    request.highlight = {
      pre_tags: ['<em>'], post_tags: ['</em>'],
      fields: { title: { number_of_fragments: 0 }, content_text: { number_of_fragments: 2, fragment_size: 150 } },
    };
  }
  return request;
}

export function hybrid({ index, query, rerankCandidates, fusion, weights, rankConstant,
  branchCandidates, rerank }) {
  const branch = field => `    (WHERE MATCH(${field}, ?q) | SORT _score DESC | LIMIT ${branchCandidates})`;
  const [fork1, fork2, fork3] = weights;
  const custom = weights.some(w => w !== 1);
  const config = fusion === 'linear' ? { normalizer: 'minmax' } : { rank_constant: rankConstant };
  if (custom) config.weights = { fork1, fork2, fork3 };
  // Keep the original pipeline for unweighted default RRF.
  const fuse = fusion === 'rrf' && !custom && rankConstant === 60
    ? '| FUSE' : `| FUSE ${fusion.toUpperCase()} WITH ${JSON.stringify(config)}`;
  const top = ['| SORT _score DESC', `| LIMIT ${rerankCandidates}`];
  return {
    query: [
      `FROM ${index} METADATA _id, _index, _score`,
      '| FORK', ...['title', 'content_text', 'content'].map(branch),
      fuse, ...top,
      ...(rerank ? [
        '| RERANK ?q ON content_text WITH {"inference_id": "my-jina-reranker"}', ...top,
      ] : []),
      `| KEEP _id, _score, ${fields.join(', ')}`,
    ].join('\n'),
    params: [{ q: query }],
  };
}

// DSL collapses on the server. For ES|QL, retain the highest ranked row per
// title from the bounded rerank window before applying the requested page size.
export function normalize(result, size) {
  const rows = result.values ? result.values.map(values =>
    Object.fromEntries(result.columns.map(({ name }, i) => [name, values[i]]))
  ) : result.hits.hits.map(h => ({
    ...h._source, _id: h._id, _score: h._score, highlight: h.highlight,
  }));
  const seen = new Set();
  const hits = [];
  for (const { _id, _score, content_text, highlight = {}, ...rest } of rows) {
    if (rest.title != null && seen.has(rest.title)) continue;
    seen.add(rest.title);
    hits.push({ ...rest, id: _id, score: _score, content: content_text, highlight });
    if (hits.length === size) break;
  }
  const data = { took: result.took ?? null, total: hits.length, hits };
  if (result.aggregations) {
    data.facets = { categories: result.aggregations.categories.buckets.map(({ key, doc_count }) =>
      ({ key, count: doc_count })) };
  }
  return data;
}
