const fields = ['title', 'content_text', 'category', 'department', 'author', 'status', 'created_at'];
const windows = [10, 20, 50, 100];

export function options(body) {
  const { query, index = 'enterprise-knowledge', size = 10, searchType = 'hybrid',
    rerankCandidates = 50 } = body ?? {};
  if (typeof query !== 'string' || !query.trim()) throw new Error('검색어(query)는 필수입니다.');
  if (typeof index !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(index)) throw new Error('단일 인덱스를 지정하세요.');
  if (!['lexical', 'vector', 'hybrid'].includes(searchType)) throw new Error('지원하지 않는 검색 방식입니다.');
  if (!Number.isInteger(size) || size < 1 || size > 100) throw new Error('size: 1–100');
  if (!windows.includes(rerankCandidates)) throw new Error('rerankCandidates: 10, 20, 50, 100');
  return { query: query.trim(), index, size, searchType, rerankCandidates: Math.max(size, rerankCandidates) };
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

export function hybrid({ index, query, rerankCandidates }) {
  const branch = field => `    (WHERE MATCH(${field}, ?q) | SORT _score DESC | LIMIT 100)`;
  return {
    query: [
      `FROM ${index} METADATA _id, _index, _score`,
      '| FORK', ...['title', 'content_text', 'content'].map(branch),
      '| FUSE', '| SORT _score DESC', `| LIMIT ${rerankCandidates}`,
      '| RERANK ?q ON content_text WITH {"inference_id": "my-jina-reranker"}',
      '| SORT _score DESC', `| LIMIT ${rerankCandidates}`,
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
