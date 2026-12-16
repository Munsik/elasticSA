import test from 'node:test';
import assert from 'node:assert/strict';
import { supportsNode } from '../check-node.mjs';
import { index, parseArgs, prepare } from './seed-plan.js';

function fixture() {
  const writes = [];
  let mapping;
  const es = {
    info: async () => ({ cluster_name: 'test', cluster_uuid: 'abc', version: { number: '9.x' } }),
    indices: {
      exists: async () => Boolean(mapping),
      getMapping: async () => ({ [index]: mapping }),
      create: async data => { mapping = data; writes.push('create'); },
      delete: async () => { mapping = undefined; writes.push('delete'); },
    },
  };
  const run = (args, confirm = assert.fail) =>
    prepare(es, { mappings: { properties: {} } }, parseArgs(args), confirm, () => {});
  return { es, run, writes };
}

test('matches the Vite 8 engine range', () => {
  for (const v of ['18.20.0', '20.18.1', '21.7.0', '22.11.0']) assert.equal(supportsNode(v), false);
  for (const v of ['20.19.0', '22.12.0', '24.0.0', '26.0.0']) assert.equal(supportsNode(v), true);
});

test('strict arguments before connecting', () => {
  for (const arg of ['--forcee', '--count=0', '--count=-1', '--count=1x', '--count=1.5'])
    assert.throws(() => parseArgs([arg]));
  assert.throws(() => parseArgs(['--force', '--append']));
  assert.throws(() => parseArgs(['--count=1', '--count=2']));
  assert.equal(parseArgs(['--count=5']).count, 5);
});

test('dry run never writes or prompts', async () => {
  const { run, writes } = fixture();
  assert.equal(await run(['--dry-run']), false);
  await run([]);
  assert.equal(await run(['--force', '--dry-run']), false);
  assert.deepEqual(writes, ['create']);
});

test('existing index requires explicit intent', async () => {
  const { run, writes } = fixture();
  await run([]);
  await assert.rejects(run([]), /exists/);
  assert.equal(await run(['--append']), true);
  await assert.rejects(run(['--force'], () => false), /cancelled/);
  assert.deepEqual(writes, ['create']);
  await run(['--force'], token => token === 'abc/' + index);
  assert.deepEqual(writes, ['create', 'delete', 'create']);
});

test('refuse legacy unmarked indices and aliases', async () => {
  const { run, es, writes } = fixture();
  await run([]);
  for (const response of [{ [index]: { mappings: {} } }, { other: {} }]) {
    es.indices.getMapping = async () => response;
    for (const flag of ['--force', '--append']) await assert.rejects(run([flag]), /Unmarked/);
  }
  assert.deepEqual(writes, ['create']);
});

test('recheck marker after confirmation', async () => {
  const { run, es, writes } = fixture();
  await run([]);
  await assert.rejects(run(['--force'], () => {
    es.indices.getMapping = async () => ({});
    return true;
  }), /Unmarked/);
  assert.deepEqual(writes, ['create']);
});
