import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsHandler } from './src/analytics.js';

const search = search_type => ({
  eventType: 'search',
  payload: { search: { query: '입사', search_type, results: { total_results: 5 } } },
});
const events = ['lexical', 'vector', 'hybrid'].map(search);
const click = { eventType: 'click', payload: {
  search: { query: '입사', search_type: 'vector' },
  document: { id: '3', index: 'enterprise-knowledge' }, page: { current: 3 },
} };
function fixture(preconfigured = false) {
  const requests = [];
  const errors = [];
  let date = new Date('2026-12-31T23:59:00Z');
  const client = {
    indices: {
      exists: async args => { requests.push(['head',args]); return true; },
      create: async args => { requests.push(['create',args]); },
    },
    bulk: async ({ operations }) => {
      requests.push(['bulk',operations]);
      return { errors: false, items: operations.filter((_,i) => i%2===0).map(() => ({create:{status:201}})) };
    },
  };
  const apm = { startSpan: () => null, captureError: err => errors.push(err) };
  const handler = analyticsHandler(client, apm, preconfigured, () => date);
  async function invoke(body) {
    const res = { code:200, status(code) { this.code=code; return this; }, json(data) { this.data=data; } };
    await handler({body}, res);
    return res;
  }
  return { client, requests, errors, invoke, advance: () => {date = new Date('2027-01-01T00:00:01Z');} };
}

test('template mode writes three comparison events in a single bulk request', async () => {
  const { requests, invoke } = fixture(true);
  assert.deepEqual((await invoke({events})).data, {ok:true,saved:3});
  assert.equal(requests.length,1);
  const [kind, ops] = requests[0];
  assert.equal(kind, 'bulk');
  assert.equal(ops.length, 6);
  assert.equal(ops[0].create._index, 'rws-search-events-2026-12');
  assert.deepEqual([ops[1],ops[3],ops[5]].map(d=>d.search.search_type), ['lexical','vector','hybrid']);
});

test('cold start shares initialization, supports a legacy click and rolls over in UTC', async () => {
  const { requests, invoke, advance } = fixture();
  await Promise.all([invoke(click),invoke({events})]);
  assert.deepEqual(requests.map(r=>r[0]), ['head','bulk','bulk']);
  assert.equal(requests[1][1][1].click_rank,3);
  advance();
  await invoke(click);
  assert.equal(requests[3][1].index,'rws-search-events-2027-01');
});

test('first month creates explicit mappings', async () => {
  const { client, requests, invoke } = fixture();
  client.indices.exists = async () => false;
  await invoke(click);
  assert.equal(requests[0][1].mappings.properties.search.properties.search_type.type, 'keyword');
});

test('report partial failure without replaying successful items', async () => {
  const { client, invoke, errors } = fixture(true);
  let attempts=0;
  client.bulk = async () => {
    attempts++;
    return {errors:true,items:[201,403,201].map(status=>({create:{status}}))};
  };
  const response = await invoke({events});
  assert.equal(response.code,502);
  assert.deepEqual(response.data,{ok:false,saved:2,failed:1});
  assert.equal(attempts,1);
  assert.equal(errors.length,1);
});

test('retry initialization on the next event after failure, keep raw errors private', async () => {
  const { client, invoke, errors } = fixture();
  client.indices.exists = async () => { throw new Error('private'); };
  const response = await invoke(click);
  assert.equal(response.code,503);
  assert.equal(JSON.stringify(response.data).includes('private'),false);
  assert.equal(errors[0].message.includes('private'),false);
  client.indices.exists = async () => true;
  assert.equal((await invoke(click)).code,200);
});

test('reject invalid batches before any request', async () => {
  const { requests, invoke } = fixture();
  for (const body of [{events:[]},{events:[...events,click]},{events:[click,{}]},{}]) {
    assert.equal((await invoke(body)).code,400);
  }
  assert.equal(requests.length,0);
});
