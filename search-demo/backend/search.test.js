import test from 'node:test';
import assert from 'node:assert/strict';
import { dsl, hybrid, normalize, options } from './src/search.js';
import { relay } from './src/stream.js';

test('each source and fused candidates are sorted and bounded before inference', () => {
  const query = '신입 "교육" | hello';
  const request = hybrid(options({ query }));
  const [sources, rest] = request.query.split('| FUSE');
  assert.equal(sources.match(/SORT _score DESC \| LIMIT 100/g).length, 3);
  assert.match(rest, /SORT _score DESC\n\| LIMIT 50\n\| RERANK \?q/);
  assert.ok(sources.startsWith('FROM enterprise-knowledge '));
  assert.equal(request.query.includes(query), false);
  assert.deepEqual(request.params, [{ q: query }]);
  assert.equal(options({ query, size: 20, rerankCandidates: 10 }).rerankCandidates, 20);
});

test('reject malformed windows, indices, sizes and modes', () => {
  for (const override of [{size: -1}, {size: 2.5}, {size: 101}, {rerankCandidates: '20'},
    {index: 'a | LIMIT 10'}, {searchType: 'unknown'}, {query: '  '}]) {
    assert.throws(() => options({ query: 'a', ...override }));
  }
});

test('DSL uses seeded field types and returns one body', () => {
  for (const searchType of ['lexical', 'vector']) {
    const request = dsl(options({ query: '보안', searchType }));
    assert.equal(request.aggs.categories.terms.field, 'category');
    assert.equal(request.collapse.field, 'title.keyword');
    assert.ok(!request._source.includes('content'));
    if (searchType === 'vector') assert.deepEqual(request.query, {match: {content: '보안'}});
    else assert.equal(request.query.multi_match.query, '보안');
  }
});

test('count visible unique titles and preserve the first ranked document id', () => {
  const table = {columns: ['_id','_score','title','content_text'].map(name => ({name})),
    values: [['1', 5, '동일', '본문'], ['2', 4, '동일', '복제'], ['3', 3, '다음', '답변']]};
  const result = normalize(table, 2);
  assert.equal(result.total, 2);
  assert.deepEqual(result.hits.map(h => h.id), ['1', '3']);
  const d = normalize({hits: {total: {value: 20}, hits: [
    {_id: '1', _score: 5, _source: {title: '동일', content_text: '본문'}}]},
    aggregations: {categories: {buckets: [{key: '교육', doc_count: 2}]}}}, 1);
  assert.deepEqual(d.hits, normalize(table, 1).hits);
  assert.equal(d.total, 1);
  assert.equal(d.facets.categories[0].count, 2);
});

function stream(raw) {
  const bytes = new TextEncoder().encode(raw);
  return new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }), {headers: {'content-type':'text/event-stream; charset=utf-8'}});
}
const frame = (type, data) => 'event: '+type+'\r\ndata: '+JSON.stringify({ data })+'\r\n\r\n';

test('UTF-8 fragments, progress and trailing conversation event yield one answer', async () => {
  const output = [];
  await relay(stream(': keepalive\r\n\r\n'+frame('tool_call', {tool_id:'tool'})+
    frame('message_chunk', {text_chunk:'한'})+frame('message_chunk', {text_chunk:'글'})+
    frame('message_complete', {message_content:'한글'})+
    frame('round_complete', {round:{response:{message:'한글'}}})+
    frame('conversation_created', {conversation_id:'abc'})), null, (...ev) => output.push(ev));
  assert.deepEqual(output, [['chunk',{text:'한'}],['chunk',{text:'글'}],['done',{conversation_id:'abc',steps:[]}]]);
});

test('round-only event, JSON and final correction', async () => {
  const round = {round:{response:{message:'done'}}};
  for (const response of [stream(frame('round_complete',round).trim()),
    Response.json({response: {message:'done'}}),
    stream(frame('message_chunk',{text_chunk:'draft'})+frame('message_complete',{message_content:'done'}))]) {
    let result = '';
    await relay(response, 'old', (event, data) => {
      if (event === 'chunk') result = data.replace ? data.text : result + data.text;
      else assert.equal(data.conversation_id, 'old');
    });
    assert.equal(result, 'done');
  }
});

test('truncated, malformed and error streams never report success', async () => {
  for (const raw of [frame('message_chunk',{text_chunk:'partial'}), 'data: {', frame('error', {})]) {
    await assert.rejects(relay(stream(raw), null, event => assert.notEqual(event, 'done')));
  }
});
