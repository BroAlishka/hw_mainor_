import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { serializeCsv } from '../src/csv.mjs';
import { getScenario } from '../src/scenarios.mjs';

// Minimal DOM surface used to exercise the application handlers without a network or browser session.
class Element {
  children = [];
  listeners = new Map();
  classList = { add: () => {}, remove: () => {} };
  value = '';
  textContent = '';

  constructor(tag) { this.tag = tag; }
  addEventListener(name, fn) { this.listeners.set(name, fn); }
  dispatch(name) { return this.listeners.get(name)(); }
  setAttribute() {}
  append(...children) {
    if (this.tag === 'select' && this.children.length === 0) this.value = children[0].value;
    this.children.push(...children);
  }
  replaceChildren() { this.children = []; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

test('the UI wires CSV import, rule selection, results and decision details together', async () => {
  const html = await readFile(new URL('../ShieldCheck.html', import.meta.url), 'utf8');
  const elements = new Map([...html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)]
    .map(([, tag, id]) => [id, new Element(tag)]));
  const get = id => elements.get(id);
  get('type-filter').value = 'all';
  get('outcome-filter').value = 'all';
  const document = {
    getElementById: get,
    createElement: tag => new Element(tag),
    querySelectorAll: () => [],
  };
  const code = html.match(/<script type="module">([\s\S]+?)<\/script>/)[1];
  new Function('document', code)(document);
  assert.match(get('target-state').textContent, /^Критерий выполнен/);

  const select = get('scenario');
  select.value = 'burst';
  select.dispatch('change');
  get('run').dispatch('click');
  assert.match(get('target-state').textContent, /^Критерий не выполнен/);

  const csv = serializeCsv(getScenario('baseline'));
  const picker = get('dataset-file');
  picker.files = [{ size: csv.length, text: async () => csv }];
  await picker.dispatch('change');
  assert.match(get('file-result').textContent, /^CSV загружен/);
  get('run').dispatch('click');
  assert.match(get('sample-count').textContent, /^Загруженный CSV/);
  assert.match(get('target-state').textContent, /^Критерий выполнен/);

  get('outcome-filter').value = 'improved';
  get('outcome-filter').dispatch('change');
  assert.equal(get('event-count').textContent, '13 из 100');
  const firstRow = get('event-rows').children[0];
  firstRow.children[0].children[0].dispatch('click');
  assert.equal(get('event-dialog').open, true);
  assert.match(get('detail-id').textContent, /SC-065/);
  get('close-dialog').dispatch('click');
  assert.equal(get('event-dialog').open, false);

  const rulesB = get('rule-settings').children[1];
  rulesB.children[1].children[0].checked = true;
  rulesB.children[2].children[0].checked = true;
  get('run').dispatch('click');
  assert.match(get('target-state').textContent, /^Критерий не выполнен/);
  get('reset-rules').dispatch('click');
  get('run').dispatch('click');
  assert.match(get('target-state').textContent, /^Критерий выполнен/);
});
