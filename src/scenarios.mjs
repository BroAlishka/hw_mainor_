const templates = [
  { title: 'Обычные регистрации', type: 'registration', volume: 'low', failures: 'low', repeat: false, suspicious: false },
  { title: 'Обычные веб-запросы', type: 'web', volume: 'medium', failures: 'low', repeat: false, suspicious: false },
  { title: 'Приглашение участников', type: 'registration', volume: 'high', failures: 'low', repeat: false, suspicious: false },
  { title: 'Пик посещаемости', type: 'web', volume: 'high', failures: 'low', repeat: false, suspicious: false },
  { title: 'Сбой формы регистрации', type: 'registration', volume: 'low', failures: 'high', repeat: false, suspicious: false },
  { title: 'Повтор штатной проверки', type: 'web', volume: 'high', failures: 'low', repeat: true, suspicious: false },
  { title: 'Ошибки при входе в форму', type: 'registration', volume: 'medium', failures: 'medium', repeat: true, suspicious: false },
  { title: 'Подозрительная серия регистраций', type: 'registration', volume: 'high', failures: 'high', repeat: true, suspicious: true },
  { title: 'Подозрительная серия веб-запросов', type: 'web', volume: 'high', failures: 'low', repeat: true, suspicious: true },
  { title: 'Необычная серия с ошибками', type: 'registration', volume: 'medium', failures: 'medium', repeat: true, suspicious: true },
  { title: 'Краткий аномальный всплеск', type: 'web', volume: 'high', failures: 'medium', repeat: false, suspicious: true },
  { title: 'Необычное событие со слабыми сигналами', type: 'web', volume: 'low', failures: 'low', repeat: false, suspicious: true },
];

export const SCENARIOS = Object.freeze([
  { id: 'baseline', name: 'Обычный пик пользователей', description: 'Контрольный набор. Среди обычных событий есть пики посещаемости и серии приглашений.', counts: [32, 32, 5, 5, 3, 2, 1, 8, 7, 2, 1, 2] },
  { id: 'bots', name: 'Массовые бот-регистрации', description: 'Чаще встречаются размеченные подозрительные серии регистраций.', counts: [19, 22, 10, 8, 6, 2, 3, 20, 3, 4, 1, 2] },
  { id: 'burst', name: 'Короткий всплеск L7-нагрузки', description: 'Среди подозрительных больше кратких всплесков без повторяемости.', counts: [25, 23, 6, 3, 3, 5, 5, 4, 5, 3, 13, 5] },
].map(scenario => Object.freeze({ ...scenario, counts: Object.freeze(scenario.counts) })));

export function getScenario(id) {
  const scenario = SCENARIOS.find(item => item.id === id);
  if (!scenario) throw new RangeError('Неизвестный сценарий');

  const events = [];
  scenario.counts.forEach((count, index) => {
    for (let i = 0; i < count; i += 1) {
      const sequence = String(events.length + 1).padStart(3, '0');
      const template = templates[index];
      const registration = template.type === 'registration';
      events.push({
        id: 'SC-' + sequence,
        ...template,
        method: registration ? 'POST' : 'GET',
        path: registration ? '/api/register' : '/register',
      });
    }
  });
  return events;
}
