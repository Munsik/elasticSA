import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaults } from '../frontend/src/experiment.js';
import { validateSuite, strategies, plan, score, execute, summarize } from '../frontend/src/benchmark.js';

const read = path=>readFileSync(new URL(path,import.meta.url),'utf8');
const suite = validateSuite(JSON.parse(read('../frontend/public/benchmark.ko.json')));
const methods = strategies(defaults);
const config = {suite,methods,k:10,repeats:1};
test('all sample judgments match seed title templates',()=>{
  const source = read('seed-data.js');
  for (const entry of suite) for (const {title} of entry.relevant) assert.ok(source.includes("'"+title+"'"),title);
});
test('reject ambiguous judgments and invalid datasets',()=>{
  for (const data of [[],null,[suite[0],suite[0]],[{query:'q',relevant:[]}],
    [{query:'q',relevant:[{title:'t',grade:3}]}],[{query:'q',relevant:[...suite[0].relevant,...suite[0].relevant]}]])
    assert.throws(()=>validateSuite(data));
});
test('graded nDCG and first relevant rank, recall includes missed labels',()=>{
  const labels=[{title:'a',grade:2},{title:'b',grade:1}];
  assert.deepEqual(score(labels,['a','b'],10),{ndcg:1,rr:1,recall:1});
  assert.deepEqual(score(labels,[],5),{ndcg:0,rr:0,recall:0});
  const s=score(labels,['x','a','a','b'],3);
  assert.equal(s.rr,.5);
  assert.equal(s.recall,.5);
  assert.ok(Math.abs(s.ndcg - 3/Math.log2(3)/(3+1/Math.log2(3)))<1e-10);
});
test('rotate first strategy, send tuning only for hybrid',()=>{
  const q=plan(suite,methods,2);
  assert.equal(q.length,40);
  assert.equal(q[4].method.name,'Vector');
  assert.equal(q[20].method.name,'Vector');
  assert.equal(methods[2].tuning.rerank,false);
  assert.equal(methods[3].tuning.rerank,true);
});
test('failure excludes a whole matched trial, not zero-hit searches',async()=>{
  let n=0;
  const result=await execute(config,async()=>{if (++n===1) throw Error('private');return {hits:[]};},new AbortController().signal);
  assert.equal(result.samples.length,20);
  assert.equal(summarize(result)[0].failed,1);
  assert.ok(summarize(result).every(x=>x.n===4 && x.ndcg===0));
  assert.ok(!JSON.stringify(result).includes('private'));
});
test('stop leaves completed samples and does not schedule new work',async()=>{
  const controller=new AbortController();
  const result=await execute(config,async()=>({hits:[]}),controller.signal,()=>controller.abort());
  assert.equal(result.samples.length,1);
  assert.equal(result.stopped,true);
  assert.equal(summarize(result)[0].mrr,null);
});
test('nearest-rank percentiles',()=>{
  const samples=Array.from({length:20},(_,i)=>({index:i,round:0,name:'a',ms:i+1,rr:1,ndcg:1,recall:1}));
  const [r]=summarize({samples,methods:[{name:'a'}]});
  assert.equal(r.p50,10);
  assert.equal(r.p95,19);
});

import { grid, budget, changes, recommend } from '../frontend/src/benchmark.js';
import { options } from './src/search.js';

test('grid deduplicates the control and budgets every arm',()=>{
  const variants=grid(defaults);
  assert.equal(variants.length,6);
  assert.deepEqual(budget(variants,5),{requests:30,semantic:30,candidates:1050});
  assert.equal(budget(methods,5).candidates,250);
  for (const v of grid({...defaults,weights:[1,2,3],rerankCandidates:20})) {
    assert.doesNotThrow(()=>options({query:'x',...v.tuning}));
  }
});
const trial = {
  ...config,sweep:true,suite:suite.slice(0,1),methods:grid(defaults).slice(0,2),
  samples:grid(defaults).slice(0,2).map(({name},i)=>({name,index:0,round:0,ms:150-i*100,ndcg:1-i*.2,rr:1,recall:1})),
};
test('recommend under p95 cap and abstain on invalid evidence',()=>{
  assert.equal(recommend(trial).name,'Hybrid');
  assert.equal(recommend({...trial,limit:100}).name,'균등 20');
  assert.ok(!recommend({...trial,limit:1}));
  assert.ok(!recommend({...trial,stopped:true}));
  assert.ok(!recommend({...trial,samples:trial.samples.map(s=>({...s,ndcg:0}))}));
  assert.ok(!recommend({...trial,samples:trial.samples.map(s=>({...s,error:'failed'}))}));
});
test('history displays signed changes only for comparable complete trials',()=>{
  const prior={...trial,samples:trial.samples.map(s=>({...s,ndcg:.9,ms:20}))};
  assert.ok(changes(trial,prior)[1].ndcg<0);
  assert.equal(changes(trial,prior)[0].p95,130);
  for (const patch of [{k:5},{suite:suite.slice(1,2)},{samples:[]},{repeats:2}])
    assert.deepEqual(changes(trial,{...prior,...patch}),[]);
});

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
test('CLI dry run budgets without a server and rejects half-specified prices',()=>{
  const cli = (...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('benchmark.mjs',import.meta.url)),...args],{encoding:'utf8'});
  const result=JSON.parse(cli('--sweep','--semantic-unit','2','--rerank-unit','1').stdout);
  assert.equal(result.dryRun,true);
  assert.equal(result.plan.plannedCost,1110);
  assert.notEqual(cli('--repeat','100').status,0);
  assert.notEqual(cli('--semantic-unit','1').status,0);
});

test('CLI live path checks health and exercises all four strategies through fetch',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if (url.endsWith('/health')) return Response.json({status:'ok',elasticsearch:{version:'fixture'}});
    const body=JSON.parse(init.body);
    calls.push(body);
    return Response.json({hits:suite.find(q=>q.query===body.query).relevant});
  });
  const original=process.argv;
  const listeners=process.listeners('SIGINT');
  let report;
  t.mock.method(console,'log',s=>{report=JSON.parse(s);});
  try {
    process.argv=['node','benchmark.mjs','--run'];
    await import('./benchmark.mjs');
  } finally {
    process.argv=original;
    for (const listener of process.listeners('SIGINT')) if (!listeners.includes(listener)) process.off('SIGINT',listener);
  }
  assert.equal(calls.length,20);
  assert.equal(report.summary.length,4);
  assert.ok(report.summary.every(r=>r.ndcg===1));
});
