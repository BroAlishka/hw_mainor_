const detectors = {
  volume: ({ volume }) => volume === 'high',
  failures: ({ failures }) => failures === 'high',
  repeatedVolume: ({ volume, repeat }) => volume === 'high' && repeat,
  repeatedFailures: ({ failures, repeat }) => failures === 'high' && repeat,
  repeatedRegistration: ({ type, failures, repeat }) =>
    type === 'registration' && failures === 'medium' && repeat,
};

export const RULE_LABELS = Object.freeze({
  volume: 'Высокий объём событий',
  failures: 'Много неуспешных операций',
  repeatedVolume: 'Высокий объём и повторяемость',
  repeatedFailures: 'Много ошибок и повторяемость',
  repeatedRegistration: 'Повторяющиеся ошибки регистрации',
});

export const DEFAULT_RULES = Object.freeze({
  A: Object.freeze(['volume', 'failures']),
  B: Object.freeze(['repeatedVolume', 'repeatedFailures', 'repeatedRegistration']),
});

export function evaluate(event, policy, rules = DEFAULT_RULES) {
  if (!Object.hasOwn(DEFAULT_RULES, policy)) throw new RangeError('Неизвестный набор правил');
  const reasons = [];
  for (const rule of rules[policy]) {
    if (!Object.hasOwn(detectors, rule)) throw new RangeError('Неизвестное условие');
    if (detectors[rule](event)) reasons.push(RULE_LABELS[rule]);
  }
  return { blocked: reasons.length > 0, reasons };
}

export function ratio(numerator, denominator) {
  return denominator === 0 ? null : numerator / denominator;
}

export function summarize(rows, policy) {
  const result = { tp: 0, fp: 0, tn: 0, fn: 0 };
  for (const row of rows) {
    const blocked = row.decisions[policy].blocked;
    const key = row.suspicious ? (blocked ? 'tp' : 'fn') : (blocked ? 'fp' : 'tn');
    result[key] += 1;
  }
  return {
    ...result,
    falsePositiveRate: ratio(result.fp, result.fp + result.tn),
    recall: ratio(result.tp, result.tp + result.fn),
    precision: ratio(result.tp, result.tp + result.fp),
  };
}

export function compare(events, rules = DEFAULT_RULES) {
  const rows = events.map(event => {
    const { id, type, title, method, path, volume, failures, repeat, suspicious } = event;
    const signals = { type, volume, failures, repeat };
    return {
      id, type, title, method, path, volume, failures, repeat, suspicious,
      decisions: { A: evaluate(signals, 'A', rules), B: evaluate(signals, 'B', rules) },
    };
  });
  return { rows, A: summarize(rows, 'A'), B: summarize(rows, 'B') };
}

export function meetsTarget({ A, B }) {
  if ([A.falsePositiveRate, B.falsePositiveRate, A.recall, B.recall].includes(null)) return null;
  return B.falsePositiveRate < A.falsePositiveRate && B.recall >= A.recall;
}
