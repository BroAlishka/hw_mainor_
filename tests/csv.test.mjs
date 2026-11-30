import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parseCsv, serializeCsv, CSV_BYTES_LIMIT, CSV_ROWS_LIMIT } from '../src/csv.mjs';
import { compare } from '../src/engine.mjs';
import { SCENARIOS, getScenario } from '../src/scenarios.mjs';

const header = 'id,method,path,volume,failures,repeat,label';
const first = 'SC-001,POST,/api/register,low,medium,1,normal';
const second = 'SC-002,GET,/register,high,low,0,suspicious';

test('round trip and repository examples reproduce the embedded metrics', async () => {
  for (const { id } of SCENARIOS) {
    const embedded = getScenario(id);
    const csv = await readFile(new URL('../examples/shieldcheck-' + id + '.csv', import.meta.url), 'utf8');
    assert.equal(csv, serializeCsv(embedded));
    const { A, B, rows } = compare(parseCsv(csv));
    assert.equal(rows.length, 100);
    assert.deepEqual(A, compare(embedded).A);
    assert.deepEqual(B, compare(embedded).B);
    assert.ok(rows.every(row => ['POST', 'GET'].includes(row.method)));
  }
});

test('CSV supports BOM, CRLF and semicolon-separated compatible fields', () => {
  const text = '\uFEFF' + [header, first, second].join('\r\n').replaceAll(',', ';') + '\r\n';
  const rows = parseCsv(text);
  assert.equal(rows[0].type, 'registration');
  assert.equal(rows[0].repeat, true);
  assert.equal(rows[1].type, 'web');
  assert.equal(rows[1].suspicious, true);
});

test('CSV rejects malformed fields, repeated IDs and anything outside the allowed operation list', () => {
  assert.throws(() => parseCsv('wrong\n' + first), /Заголовок/);
  for (const row of [
    first.replace('/api/register', 'https://example.invalid/register'),
    first.replace('/api/register', '/register?extra=data'),
    first.replace('SC-001', 'real-user'),
    first.replace('medium', '=1+1'),
    first.replace('normal', 'other'),
    first + ',unexpected',
  ]) {
    assert.throws(() => parseCsv([header, row].join('\n')), /Строка 2/);
  }
  assert.throws(() => parseCsv([header, first, first].join('\n')), /Строка 3/);
});

test('CSV enforces both size limits and requires at least one event', () => {
  assert.throws(() => parseCsv('x'.repeat(CSV_BYTES_LIMIT + 1)), /256 КиБ/);
  assert.throws(() => parseCsv([header, ...Array(CSV_ROWS_LIMIT + 1).fill(first)].join('\n')), /2000/);
  assert.throws(() => parseCsv(header), /от 1/);
});
