// node --test cloudflare/cron/src/index.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import worker, { SCHEDULE, dispatch, workflowFor } from './index.mjs';

const env = { GITHUB_REPO: 'owner/repo', GITHUB_REF: 'main', GITHUB_DISPATCH_TOKEN: 't0ken' };

test('every cron in wrangler.jsonc maps to a workflow, and back', () => {
  const config = JSON.parse(
    readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''),
  );
  assert.deepEqual([...config.triggers.crons].sort(), Object.keys(SCHEDULE).sort());
  assert.equal(workflowFor('7 * * * *'), 'catalogs.yml');
  assert.equal(workflowFor('41 * * * *'), 'mirror.yml');
  assert.equal(workflowFor('0 0 * * *'), null);
});

test('dispatch posts to the workflow_dispatch endpoint with the token and ref', async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, init });
    return new Response(null, { status: 204 });
  };
  await dispatch('catalogs.yml', env, fake);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.github.com/repos/owner/repo/actions/workflows/catalogs.yml/dispatches');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer t0ken');
  assert.ok(calls[0].init.headers['User-Agent']);
  assert.deepEqual(JSON.parse(calls[0].init.body), { ref: 'main' });
});

test('dispatch throws on anything but 204, with GitHub\'s message', async () => {
  const fake = async () => new Response('{"message":"Bad credentials"}', { status: 401 });
  await assert.rejects(dispatch('mirror.yml', env, fake), /mirror\.yml → 401: .*Bad credentials/);
});

test('dispatch refuses to run without a token', async () => {
  await assert.rejects(dispatch('mirror.yml', { ...env, GITHUB_DISPATCH_TOKEN: '' }, async () => {
    throw new Error('should not fetch');
  }), /not set/);
});

test('scheduled() ignores an unknown cron without calling GitHub', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('should not fetch');
  };
  try {
    await worker.scheduled({ cron: '0 0 * * *' }, env);
  } finally {
    globalThis.fetch = realFetch;
  }
});
