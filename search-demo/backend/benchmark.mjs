// Reuse the browser's planner and scorer against the running demo backend.
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { defaults } from '../frontend/src/experiment.js';
import { validateSuite, strategies, budget, execute, summarize, complete, grid, recommend } from '../frontend/src/benchmark.js';

const string = {type:'string'};
const {values:args} = parseArgs({options:{
  run:{type:'boolean'}, sweep:{type:'boolean'}, suite:string, repeat:string, p95:string,
  'semantic-unit':string, 'rerank-unit':string,
}});
const file=args.suite ?? new URL('../frontend/public/benchmark.ko.json',import.meta.url);
const suite=validateSuite(JSON.parse(readFileSync(file,'utf8')));
const repeats=Number(args.repeat??1);
const limit=Number(args.p95??0);
if (![1,2,3,5].includes(repeats)) throw Error('Use --repeat 1, 2, 3 or 5');
if (args.p95!==undefined && (!Number.isInteger(limit) || limit<1 || limit>60000))
  throw Error('Expected --p95 in milliseconds (1–60000)');
const methods=args.sweep?grid(defaults):strategies(defaults);
const plan=budget(methods,suite.length*repeats);
if (args['semantic-unit']!==undefined || args['rerank-unit']!==undefined) {
  const units=[args['semantic-unit'],args['rerank-unit']];
  if (units.some(u=>!u?.trim() || !Number.isFinite(+u) || +u<0)) throw Error('Provide both nonnegative unit costs');
  plan.assumedUnitCosts={semanticQuery:+units[0],rerankCandidate:+units[1]};
  plan.plannedCost=plan.semantic*units[0]+plan.candidates*units[1];
}
if (!args.run) {
  console.log(JSON.stringify({dryRun:true,plan,methods},null,2));
} else {
  const controller=new AbortController();
  process.once('SIGINT',()=>controller.abort());
  async function api(path,body) {
    const response=await fetch('http://127.0.0.1:3000/api/'+path,{
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]),
      redirect:'error',method:body?'POST':'GET',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    });
    if (!response.ok) throw Object.assign(Error('HTTP '+response.status),{response});
    return response.json();
  }
  const health=await api('health');
  if (health.status!=='ok' || !health.elasticsearch?.version) throw Error('Elasticsearch unavailable');
  const config={suite,repeats,k:10,methods,sweep:!!args.sweep,limit,startedAt:new Date().toISOString()};
  const run=await execute(config,body=>api('search',body),controller.signal);
  const summary=summarize(run);
  const candidate=recommend(run,summary);
  console.log(JSON.stringify({...run,version:health.elasticsearch.version,plan,summary,candidate},null,2));
  if (!complete(run) || (args.sweep ? !candidate : !summary.some(row=>row.ndcg>0 && (!limit || row.p95<=limit))))
    process.exitCode=1;
}
