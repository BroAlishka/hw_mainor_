import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const [html, css, app, scenarios, engine, csv] = await Promise.all(
  ['index.html', 'styles.css', 'src/app.mjs', 'src/scenarios.mjs', 'src/engine.mjs', 'src/csv.mjs'].map(read),
);

const script = '\n' + [engine, scenarios, csv, app]
  .join('\n')
  .replace(/^import .*;\n/gm, '')
  .replace(/^export /gm, '');
const style = '\n' + css;
const digest = content => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'";
const result = html
  .replace("script-src 'self'", 'script-src ' + digest(script))
  .replace("style-src 'self'", 'style-src ' + digest(style))
  .replace('  <link rel="stylesheet" href="styles.css">', '  <style>' + style + '</style>')
  .replace(/^  <link rel="icon"[^\n]*\n/m, '')
  .replace('<script type="module" src="src/app.mjs"></script>', '<script type="module">' + script + '</script>');

await writeFile(process.argv[2] ?? new URL('ShieldCheck.html', root), result);
