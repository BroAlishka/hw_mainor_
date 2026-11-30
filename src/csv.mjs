export const CSV_BYTES_LIMIT = 256 * 1024;
export const CSV_ROWS_LIMIT = 2000;
const fields = ['id', 'method', 'path', 'volume', 'failures', 'repeat', 'label'];
const httpTypes = new Map([
  ['POST /api/register', 'registration'],
  ['POST /register', 'registration'],
  ['GET /register', 'web'],
  ['GET /api/register/status', 'web'],
]);
const validLevels = new Set(['low', 'medium', 'high']);

export function parseCsv(text) {
  if (new TextEncoder().encode(text).length > CSV_BYTES_LIMIT) {
    throw new Error('CSV превышает лимит 256 КиБ.');
  }

  const lines = text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (lines.length < 2 || lines.length > CSV_ROWS_LIMIT + 1) {
    throw new Error('CSV должен содержать от 1 до 2000 событий.');
  }
  const separator = lines[0].includes(';') ? ';' : ',';
  if (lines[0] !== fields.join(separator)) {
    throw new Error('Заголовок CSV отличается от образца.');
  }

  const ids = new Set();
  return lines.slice(1).map((line, index) => {
    const parts = line.split(separator);
    const [id, method, path, volume, failures, repeat, label] = parts;
    const type = httpTypes.get(method + ' ' + path);
    if (parts.length !== fields.length || !/^SC-[0-9]{3,6}$/.test(id) || ids.has(id) ||
        !type || !validLevels.has(volume) || !validLevels.has(failures) ||
        !['0', '1'].includes(repeat) || !['normal', 'suspicious'].includes(label)) {
      throw new Error('Строка ' + (index + 2) + ' не соответствует формату или содержит повторный ID.');
    }
    ids.add(id);
    return {
      id, type, method, path, volume, failures,
      title: type === 'registration' ? 'Запрос регистрации' : 'Запрос к странице регистрации',
      repeat: repeat === '1',
      suspicious: label === 'suspicious',
    };
  });
}

export function serializeCsv(events) {
  return [fields.join(','), ...events.map(event =>
    [event.id, event.method, event.path, event.volume, event.failures, Number(event.repeat),
      event.suspicious ? 'suspicious' : 'normal'].join(','),
  )].join('\n') + '\n';
}
