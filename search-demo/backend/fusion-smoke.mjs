// CI fixture uses three text fields to exercise real ES|QL without external inference.
import assert from 'node:assert/strict';
import { options, dsl, hybrid, normalize } from './src/search.js';

async function send(path, body, method='POST') {
  const response = await fetch('http://127.0.0.1:19200/'+path, {
    method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
  });
  if (!response.ok) throw Error(await response.text());
  return response.json();
}

const index = 'fusion-smoke-'+crypto.randomUUID();
await send(index, {mappings:{properties:{
  title:{type:'text',fields:{keyword:{type:'keyword'}}}, content_text:{type:'text'},
  content:{type:'text'}, category:{type:'keyword'}, department:{type:'keyword'},
  author:{type:'keyword'}, status:{type:'keyword'}, created_at:{type:'date'},
}}}, 'PUT');
for (const field of ['title','content_text','content']) {
  await send(index+'/_doc?refresh=true', {
    title:field+' guide',content:'other',content_text:'other',category:'it',[field]:'vpn',
  });
}
// Give every min-max branch a second, lower BM25 score.
const low = 'vpn '+'reference '.repeat(25);
// Use disjoint matches so RRF does not reward a document present in all branches.
for (const field of ['title','content_text','content']) {
  await send(index+'/_doc?refresh=true', {
    title:field+' manual',content:'other',content_text:'other',category:'it',[field]:low,
  });
}
const base=options({index,query:'vpn',rerank:false,searchType:'lexical'});
const {index:target,...body}=dsl(base);
assert.equal(normalize(await send(target+'/_search',body),10).hits.length,4);
for (const fusion of ['rrf','linear']) {
  for (const weights of [[3,1,1],[1,1,3]]) {
    const response=await send('_query',hybrid({...base,fusion,weights}));
    assert.ok(!response.is_partial);
    const {hits}=normalize(response,10);
    assert.equal(hits.length,6);
    assert.equal(hits[0].title,weights[0]===3?'vpn':'content guide');
    console.log(fusion,weights,hits.map(h=>h.title));
  }
}
