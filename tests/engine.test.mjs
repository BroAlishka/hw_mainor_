import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, evaluate, meetsTarget, ratio } from '../src/engine.mjs';
import { getScenario, SCENARIOS } from '../src/scenarios.mjs';

const ordinaryPeak = { type: 'web', volume: 'high', failures: 'low', repeat: false };
const repeatedSeries = { ...ordinaryPeak, repeat: true };

test('B releases a legitimate one-time peak', () => {
  assert.equal(evaluate(ordinaryPeak, 'A').blocked, true);
  assert.deepEqual(evaluate(ordinaryPeak, 'B'), { blocked: false, reasons: [] });
});

test('both rule sets flag a repeated high-volume series with an explanation', () => {
  assert.equal(evaluate(repeatedSeries, 'A').blocked, true);
  assert.deepEqual(evaluate(repeatedSeries, 'B'), {
    blocked: true, reasons: ['Высокий объём и повторяемость'],
  });
});

test('B has a separate registration rule', () => {
  const registration = { type: 'registration', volume: 'medium', failures: 'medium', repeat: true };
  assert.equal(evaluate(registration, 'A').blocked, false);
  assert.equal(evaluate(registration, 'B').blocked, true);
  assert.equal(evaluate({ ...registration, type: 'web' }, 'B').blocked, false);
});

test('benchmark scenarios are deterministic and contain 100 valid unique IDs each', () => {
  for (const { id } of SCENARIOS) {
    const events = getScenario(id);
    assert.deepEqual(events, getScenario(id));
    assert.equal(events.length, 100);
    assert.equal(new Set(events.map(event => event.id)).size, 100);
    assert.ok(events.every(event => /^SC-\d{3}$/.test(event.id)));
  }
});

const expected = {
  baseline: { A: [16, 15, 65, 4], B: [17, 3, 77, 3] },
  bots: { A: [24, 26, 44, 6], B: [27, 5, 65, 3] },
  burst: { A: [22, 17, 53, 8], B: [12, 10, 60, 18] },
};

for (const { id } of SCENARIOS) {
  test('confusion matrix and calculated rates for ' + id, () => {
    const comparison = compare(getScenario(id));
    for (const policy of ['A', 'B']) {
      const { tp, fp, tn, fn, falsePositiveRate, recall, precision } = comparison[policy];
      assert.deepEqual([tp, fp, tn, fn], expected[id][policy]);
      assert.equal(tp + fp + tn + fn, comparison.rows.length);
      assert.equal(falsePositiveRate, fp / (fp + tn));
      assert.equal(recall, tp / (tp + fn));
      assert.equal(precision, tp / (tp + fp));
    }
  });
}

test('undefined rates stay null for empty or single-class datasets', () => {
  assert.equal(ratio(0, 0), null);
  const empty = compare([]).A;
  assert.deepEqual([empty.falsePositiveRate, empty.recall, empty.precision], [null, null, null]);
  const normal = compare([{ ...ordinaryPeak, suspicious: false }]).A;
  assert.deepEqual([normal.falsePositiveRate, normal.recall], [1, null]);
});

test('reference labels affect scoring and never affect a policy decision', () => {
  const rows = compare([{ ...ordinaryPeak, suspicious: false }, { ...ordinaryPeak, suspicious: true }]).rows;
  assert.deepEqual(rows[0].decisions, rows[1].decisions);
  assert.notEqual(rows[0].suspicious, rows[1].suspicious);
});

test('unknown scenario and policy keys are rejected', () => {
  for (const key of ['__proto__', 'toString', 'unknown']) {
    assert.throws(() => getScenario(key), RangeError);
    assert.throws(() => evaluate(ordinaryPeak, key), RangeError);
  }
});

test('each policy can independently select any rule or no rules', () => {
  const events = getScenario('baseline');
  const defaults = compare(events);
  const custom = compare(events, { A: [], B: ['volume', 'failures'] });
  assert.equal(custom.A.tp + custom.A.fp, 0);
  assert.deepEqual(custom.B, defaults.A);
  assert.throws(() => evaluate(ordinaryPeak, 'A', { A: ['__proto__'] }), RangeError);
});

test('acceptance requires strictly lower false positive rate and no recall loss', () => {
  assert.equal(meetsTarget(compare(getScenario('baseline'))), true);
  assert.equal(meetsTarget(compare(getScenario('bots'))), true);
  assert.equal(meetsTarget(compare(getScenario('burst'))), false);
  assert.equal(meetsTarget(compare(getScenario('baseline'), { A: [], B: [] })), false);
  assert.equal(meetsTarget(compare([])), null);
});
