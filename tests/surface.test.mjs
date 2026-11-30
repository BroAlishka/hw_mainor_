import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const [html, app, data, engine, csv] = await Promise.all(
  ['index.html', 'src/app.mjs', 'src/scenarios.mjs', 'src/engine.mjs', 'src/csv.mjs'].map(read),
);

test('CSP restricts connections, forms, scripts and styles', () => {
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
  for (const directive of ["default-src 'none'", "connect-src 'none'", "form-action 'none'",
    "script-src 'self'", "style-src 'self'", "object-src 'none'", "base-uri 'none'"]) {
    assert.ok(policy.split('; ').includes(directive));
  }
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
});

test('runtime has no network, storage, dynamic code or HTML injection interfaces', () => {
  const runtime = [app, data, engine, csv].join('\n');
  assert.doesNotMatch(runtime, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|eval|Function|innerHTML|outerHTML|insertAdjacentHTML)\b/);
  assert.doesNotMatch(html, /\b(?:src|href)=["'](?:https?:)?\/\//i);
  assert.doesNotMatch(html, /<form\b|\son\w+\s*=/i);
  assert.match(app, /\.textContent\s*=/);
  assert.match(html, /<input type="file" id="dataset-file"/);
  assert.match(app, /parseCsv\(await file\.text\(\)\)/);
});
