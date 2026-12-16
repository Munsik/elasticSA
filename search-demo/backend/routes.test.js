import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import express from 'express';
import { Transport } from '@elastic/elasticsearch';

// node --test isolates this file. Exercise the real route handlers and JS client
// without opening a port, using credentials or sending a request.
test('Express routes send ES request bodies and relay Kibana SSE', async t => {
  process.env.ES_CLOUD_ID = 'lab:' + Buffer.from('example.invalid$es$kb').toString('base64');
  process.env.ES_API_KEY = 'fixture';
  process.env.KIBANA_URL = 'https://kb.example.invalid';
  const requests = [];
  t.mock.method(Transport.prototype, 'request', async req => {
    requests.push(req);
    return req.path === '/_query' ? { columns: [], values: [] } : { hits: { hits: [] } };
  });
  const kibana = t.mock.method(globalThis, 'fetch', async () => new Response(
    'event: message_complete\ndata: {"data":{"message_content":"안녕"}}\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } }
  ));
  const routes = {};
  const post = express.application.post;
  t.mock.method(express.application, 'post', function(path, handler) {
    routes[path] = handler;
    return post.call(this, path, handler);
  });
  t.mock.method(express.application, 'listen', () => {});
  await import('./src/index.js');
  assert.equal(routes['/api/seed'], undefined);
  for (const searchType of ['lexical', 'vector', 'hybrid']) {
    let response;
    await routes['/api/search']({body: {query: '검색', searchType}}, {json: data => { response = data; }});
    assert.equal(response.total, 0);
  }
  assert.equal(requests[0].path, '/enterprise-knowledge/_search');
  assert.equal(requests[1].body.query.match.content, '검색');
  assert.equal(requests[2].path, '/_query');
  assert.deepEqual(requests[2].body.params, [{ q: '검색' }]);
  const chunks = [];
  const res = Object.assign(new EventEmitter(), {
    setHeader() {}, flushHeaders() {}, write(s) { chunks.push(s); }, end() {},
  });
  await routes['/api/chat']({body: {input: '안녕', conversation_id: 'id'}}, res);
  assert.equal(kibana.mock.calls[0].arguments[0], 'https://kb.example.invalid/api/agent_builder/converse/async');
  assert.match(chunks[0], /event: chunk.*안녕/s);
  assert.match(chunks[1], /event: done.*"conversation_id":"id"/s);
});
