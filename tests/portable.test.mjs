import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const build = fileURLToPath(new URL('../scripts/make-portable.mjs', import.meta.url));
const bundled = fileURLToPath(new URL('../ShieldCheck.html', import.meta.url));

test('portable build is reproducible and CSP hashes match its exact inline resources', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'shieldcheck-test-'));
  try {
    const path = join(temp, 'ShieldCheck.html');
    await promisify(execFile)(process.execPath, [build, path]);
    const html = await readFile(path, 'utf8');
    assert.equal(html, await readFile(bundled, 'utf8'));
    for (const [directive, pattern] of [
      ['style-src', /<style>([\s\S]+?)<\/style>/],
      ['script-src', /<script type="module">([\s\S]+?)<\/script>/],
    ]) {
      const payload = html.match(pattern)?.[1];
      assert.ok(payload);
      const hash = createHash('sha256').update(payload).digest('base64');
      assert.ok(html.includes(directive + " 'sha256-" + hash + "'"));
    }
    const script = html.match(/<script type="module">([\s\S]+?)<\/script>/)?.[1];
    assert.doesNotMatch(script, /^import |^export /m);
    assert.doesNotThrow(() => new Function(script));
    assert.doesNotMatch(html, /<(?:script|link)\b[^>]+(?:src|href)=/i);
  } finally {
    await rm(temp, { recursive: true });
  }
});
