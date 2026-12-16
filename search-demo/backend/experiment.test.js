import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, compare, exportRun, record, snapshot } from '../frontend/src/experiment.js';
import { options, hybrid } from './src/search.js';

const build = extra => hybrid(options({ query: '휴가', ...extra })).query;
test('default pipeline preserved and UI agrees with API', () => {
  assert.equal(build({}), build(defaults));
  assert.match(build({}), /\| FUSE\n/);
  assert.match(build({}), /\| RERANK /);
});
test('weighted RRF preserves branch order and candidate caps', () => {
  const q = build({weights:[2,1,0.5],rankConstant:15,branchCandidates:200,rerankCandidates:20});
  const config = JSON.parse(q.split('FUSE RRF WITH ')[1].split('\n')[0]);
  assert.deepEqual(config, {rank_constant:15,weights:{fork1:2,fork2:1,fork3:0.5}});
  assert.equal(q.match(/LIMIT 200\)/g).length,3);
  assert.match(q,/LIMIT 20\n\| RERANK/);
  assert.ok(q.indexOf('MATCH(title,') < q.indexOf('MATCH(content_text,'));
  assert.ok(q.indexOf('MATCH(content_text,') < q.indexOf('MATCH(content,'));
});
test('Linear normalizes scores and supports a complete rerank bypass', () => {
  const q = build({fusion:'linear',rerank:false,weights:[1,1,2]});
  assert.match(q, /FUSE LINEAR WITH .*"normalizer":"minmax"/);
  assert.match(q, /"fork3":2/);
  assert.doesNotMatch(q, /rank_constant|RERANK|inference_id/);
  assert.match(q, /MATCH\(content, \?q\)/);
});
test('reject malformed tuning inputs', () => {
  for (const bad of [{weights:[1,2]}, {weights:[1,2,3,4]}, {weights:[1,1,NaN]}, {weights:[1,1,6]},
    {weights:[1,0,0]}, {fusion:'invalid'}, {rankConstant:0}, {rankConstant:1.5},
    {branchCandidates:'100'}, {rerank:'false'}]) assert.throws(() => build(bad));
});

const run = (ids, q='휴가', k=10) => snapshot(q,k,{experiment:{settings:defaults},
  hits: ids.map(id=>({id,title:'same title',content:'private document'}))});
test('compare by id and use one shared graded pool with exponential gains', () => {
  const state = record(record(null,run(['a','b'])),run(['b','c']));
  state.ratings.set('b',2).set('c',1);
  assert.equal(compare(state).b,null);
  state.ratings.set('a',0);
  const result = compare(state);
  assert.equal(result.overlap,1);
  assert.equal(result.b,1);
  assert.ok(Math.abs(result.a - 3/Math.log2(3)/(3+1/Math.log2(3))) < 1e-10);
  assert.deepEqual(result.rows.map(r=>[r.a,r.b]),[[2,1],[undefined,2],[1,undefined]]);
  assert.ok(!JSON.stringify(exportRun(state)).includes('private document'));
});
test('avoid stale ratings and misleading zero scores', () => {
  const state = record(null,run(['a']));
  state.ratings.set('a',0);
  assert.equal(compare(state).a,null);
  for (const changed of [run(['b'],'기타'),run(['a'],'휴가',5)]) {
    const next = record(state,changed);
    assert.equal(next.current,null);
    assert.equal(next.ratings.size,0);
  }
  assert.equal(compare(record(null,run([undefined]))).valid,false);
  assert.equal(record(state,run(['b'])).base,state.base);
});
