import { compare, DEFAULT_RULES, RULE_LABELS, meetsTarget } from './engine.mjs';
import { CSV_BYTES_LIMIT, parseCsv, serializeCsv } from './csv.mjs';
import { getScenario, SCENARIOS } from './scenarios.mjs';

const byId = id => document.getElementById(id);
const scenarioControl = byId('scenario');
const eventType = byId('type-filter');
const outcome = byId('outcome-filter');
const dialog = byId('event-dialog');
const fileControl = byId('dataset-file');
const ruleInputs = { A: [], B: [] };
const pageSize = 8;
const percentage = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 2 });
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const levels = { low: 'Низкий', medium: 'Средний', high: 'Высокий' };
let result;
let currentPage = 0;
let csvDataset;
let loadSequence = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function percent(value) {
  return value === null ? '—' : percentage.format(value);
}

function deltaPoints(value) {
  const rounded = Math.round(value * 10000) / 100;
  if (rounded === 0) return 'Без изменений';
  const sign = rounded < 0 ? '−' : '+';
  return sign + number.format(Math.abs(rounded)) + ' п. п.';
}

function addMetric({ title, note, a, b, unit, better }) {
  const card = element('article', 'metric-card');
  const header = element('div', 'metric-header');
  const difference = a === null || b === null ? null : b - a;
  header.append(element('h3', '', title));
  if (difference !== null) {
    const state = difference === 0 ? 'neutral' : Math.sign(difference) === better ? 'good' : 'caution';
    const value = unit === 'rate' ? deltaPoints(difference) : difference === 0 ? 'Без изменений' :
      (difference < 0 ? '−' : '+') + Math.abs(difference) + ' событий';
    header.append(element('span', 'delta ' + state, value));
  }
  const values = element('div', 'metric-values');
  for (const [policy, value] of [['A', a], ['B', b]]) {
    if (policy === 'B') values.append(element('span', 'value-arrow', '→'));
    const group = element('div', 'metric-number');
    group.append(element('span', 'value-policy policy-' + policy.toLowerCase(), policy));
    group.append(element('strong', '', unit === 'rate' ? percent(value) : value));
    values.append(group);
  }
  card.append(header, values, element('p', '', note));
  byId('metrics').append(card);
}

function renderMetrics(scenario) {
  const { A, B, rows } = result;
  byId('sample-count').textContent = scenario.name + ' · ' + rows.length + ' событий';
  byId('metrics').replaceChildren();
  const target = meetsTarget(result);
  const targetState = byId('target-state');
  targetState.className = 'target-state ' + (target === true ? 'good' : target === false ? 'caution' : 'neutral');
  targetState.textContent = target === true ?
    'Критерий выполнен. Ложных блокировок меньше, выявление сохранилось или выросло.' :
    target === false ? 'Критерий не выполнен. Для принятия B нужно снизить ложные блокировки и сохранить выявление.' :
      'Для оценки критерия нужны обычные и подозрительные события.';
  addMetric({
    title: 'Ложные блокировки', note: 'Доля от всех обычных событий',
    a: A.falsePositiveRate, b: B.falsePositiveRate, unit: 'rate', better: -1,
  });
  addMetric({
    title: 'Выявленные подозрительные', note: 'Доля от всех подозрительных событий',
    a: A.recall, b: B.recall, unit: 'rate', better: 1,
  });
  addMetric({
    title: 'Пропущенные аномалии', note: 'Подозрительные события, которые пропустили',
    a: A.fn, b: B.fn, unit: 'count', better: -1,
  });

  const labels = [
    ['tp', 'Выявлено подозрительных'], ['fp', 'Заблокировано обычных'],
    ['tn', 'Пропущено обычных'], ['fn', 'Пропущено подозрительных'],
  ];
  const grid = byId('result-grid');
  grid.replaceChildren();
  for (const policy of ['A', 'B']) {
    const card = element('article', 'result-policy');
    const badge = element('span', 'rule-mark policy-' + policy.toLowerCase(), policy);
    const heading = element('h4', 'result-heading');
    heading.append(badge, element('span', '', 'Набор ' + policy));
    card.append(heading);
    for (const [key, label] of labels) {
      const metric = element('div', 'count-row');
      const bar = element('meter', 'meter ' + key);
      bar.min = 0;
      bar.max = rows.length;
      bar.value = result[policy][key];
      bar.setAttribute('aria-label', label);
      metric.append(element('span', '', label), element('strong', '', result[policy][key]), bar);
      card.append(metric);
    }
    grid.append(card);
  }
}

function badge(text, tone) {
  return element('span', 'badge ' + tone, text);
}

function typeLabel(type) {
  return type === 'registration' ? 'Регистрация' : 'Веб-запрос';
}

function decisionBadge(decision) {
  return decision.blocked ? badge('Блок', 'block') : badge('Пропуск', 'pass');
}

function showDetail(row) {
  byId('detail-id').textContent = row.id + ' · ' + typeLabel(row.type);
  byId('detail-title').textContent = row.title;
  const wrapper = byId('detail-content');
  wrapper.replaceChildren();
  const truth = element('p', 'truth');
  truth.append('Эталонная метка ', row.suspicious ? badge('Подозрительное', 'block') : badge('Обычное', 'pass'));
  wrapper.append(truth);
  const signals = element('dl', 'signals');
  for (const [key, value] of [['HTTP-запрос', row.method + ' ' + row.path], ['Объём', levels[row.volume]], ['Ошибки', levels[row.failures]], ['Повторяемость', row.repeat ? 'Есть' : 'Нет']]) {
    const box = element('div', '');
    box.append(element('dt', '', key), element('dd', '', value));
    signals.append(box);
  }
  wrapper.append(signals);
  const decisions = element('div', 'detail-decisions');
  for (const policy of ['A', 'B']) {
    const decision = row.decisions[policy];
    const card = element('article', '');
    const header = element('h3', '');
    header.append(element('span', 'rule-mark policy-' + policy.toLowerCase(), policy), decisionBadge(decision));
    const assessment = decision.blocked === row.suspicious ? 'Верное решение' :
      row.suspicious ? 'Пропущенная аномалия' : 'Ложная блокировка';
    card.append(header, element('strong', '', assessment),
      element('p', '', decision.reasons.join(' · ') || 'Условия блокировки не сработали.'));
    decisions.append(card);
  }
  wrapper.append(decisions);
  dialog.showModal();
}

function visibleRows() {
  return result.rows.filter(row => {
    if (eventType.value !== 'all' && row.type !== eventType.value) return false;
    const a = row.decisions.A.blocked;
    const b = row.decisions.B.blocked;
    switch (outcome.value) {
      case 'different': return a !== b;
      case 'improved': return !row.suspicious && a && !b;
      case 'b-error': return b !== row.suspicious;
      default: return true;
    }
  });
}

function renderTable() {
  const body = byId('event-rows');
  const found = visibleRows();
  const offset = currentPage * pageSize;
  body.replaceChildren();
  byId('event-count').textContent = found.length + ' из ' + result.rows.length;
  for (const row of found.slice(offset, offset + pageSize)) {
    const tr = element('tr', '');
    const cell = element('td', '');
    const button = element('button', 'event-button', row.title);
    button.type = 'button';
    button.append(element('span', '', row.id));
    button.addEventListener('click', () => showDetail(row));
    cell.append(button);
    const type = element('td', '', typeLabel(row.type));
    type.append(element('small', 'http-operation', row.method + ' ' + row.path));
    const truth = element('td', '');
    truth.append(row.suspicious ? badge('Подозрительное', 'block') : badge('Обычное', 'neutral'));
    const a = element('td', '');
    a.append(decisionBadge(row.decisions.A));
    const b = element('td', '');
    b.append(decisionBadge(row.decisions.B));
    tr.append(cell, type, truth, a, b);
    body.append(tr);
  }
  if (found.length === 0) {
    const row = element('tr', '');
    const cell = element('td', 'empty-table', 'По этим фильтрам совпадений нет.');
    cell.colSpan = 5;
    row.append(cell);
    body.append(row);
  }
  byId('page-summary').textContent = found.length === 0 ? '0 событий' :
    (offset + 1) + '–' + Math.min(offset + pageSize, found.length) + ' из ' + found.length;
  byId('prev').disabled = currentPage === 0;
  byId('next').disabled = offset + pageSize >= found.length;
}

function run() {
  const scenario = activeScenario();
  const events = scenario.id === 'csv' ? csvDataset : getScenario(scenario.id);
  const rules = Object.fromEntries(Object.entries(ruleInputs).map(([policy, inputs]) =>
    [policy, inputs.filter(input => input.checked).map(input => input.value)],
  ));
  result = compare(events, rules);
  currentPage = 0;
  eventType.value = 'all';
  outcome.value = 'all';
  renderMetrics(scenario);
  renderTable();
  byId('status').textContent = 'Расчёт завершён. Сценарий «' + scenario.name + '».';
}

for (const scenario of SCENARIOS) {
  const option = element('option', '', scenario.name);
  option.value = scenario.id;
  scenarioControl.append(option);
}

function activeScenario() {
  return scenarioControl.value === 'csv' ?
    { id: 'csv', name: 'Загруженный CSV', description: 'Расчёт по загруженным учебным HTTP-запросам.' } :
    SCENARIOS.find(item => item.id === scenarioControl.value);
}

function describeScenario() {
  const scenario = activeScenario();
  byId('scenario-description').textContent = scenario.description;
  const example = scenario.id === 'csv' ? SCENARIOS[0] : scenario;
  const download = byId('download-scenario');
  download.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(serializeCsv(getScenario(example.id)));
  download.download = 'shieldcheck-' + example.id + '.csv';
}

function resetRules() {
  for (const [policy, inputs] of Object.entries(ruleInputs)) {
    for (const input of inputs) input.checked = DEFAULT_RULES[policy].includes(input.value);
  }
}

for (const policy of ['A', 'B']) {
  const fieldset = element('fieldset', '');
  fieldset.append(element('legend', '', 'Набор ' + policy));
  for (const [rule, label] of Object.entries(RULE_LABELS)) {
    const choice = element('label', '');
    const input = element('input', '');
    input.type = 'checkbox';
    input.value = rule;
    choice.append(input, element('span', '', label));
    fieldset.append(choice);
    ruleInputs[policy].push(input);
  }
  byId('rule-settings').append(fieldset);
}
resetRules();
byId('reset-rules').addEventListener('click', resetRules);
scenarioControl.addEventListener('change', () => {
  loadSequence += 1;
  describeScenario();
  byId('file-result').classList.remove('file-error');
  byId('file-result').textContent = scenarioControl.value === 'csv' ?
    'CSV загружен. Строк: ' + csvDataset.length + '.' : 'Выбран встроенный сценарий.';
});
fileControl.addEventListener('change', async () => {
  const file = fileControl.files[0];
  if (!file) return;
  fileControl.value = '';
  const sequence = ++loadSequence;
  const fileResult = byId('file-result');
  fileResult.textContent = 'Проверяем формат CSV…';
  fileResult.classList.remove('file-error');
  try {
    if (file.size > CSV_BYTES_LIMIT) throw new Error('CSV превышает лимит 256 КиБ.');
    const events = parseCsv(await file.text());
    if (sequence !== loadSequence) return;
    if (!csvDataset) {
      const option = element('option', '', 'Загруженный CSV');
      option.value = 'csv';
      scenarioControl.append(option);
    }
    csvDataset = events;
    scenarioControl.value = 'csv';
    describeScenario();
    fileResult.textContent = 'CSV загружен. Строк: ' + events.length + '. Нажмите «Сравнить правила».';
  } catch (error) {
    if (sequence !== loadSequence) return;
    fileResult.textContent = error.message;
    fileResult.classList.add('file-error');
  }
});
byId('run').addEventListener('click', run);
byId('close-dialog').addEventListener('click', () => dialog.close());
for (const control of [eventType, outcome]) {
  control.addEventListener('change', () => {
    currentPage = 0;
    renderTable();
  });
}
byId('prev').addEventListener('click', () => { currentPage -= 1; renderTable(); });
byId('next').addEventListener('click', () => { currentPage += 1; renderTable(); });
for (const link of document.querySelectorAll('aside nav a')) {
  link.addEventListener('click', () => {
    document.querySelector('aside nav .active').classList.remove('active');
    link.classList.add('active');
  });
}
describeScenario();
run();
