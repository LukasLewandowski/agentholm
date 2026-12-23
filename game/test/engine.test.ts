import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { enginePath, findInstalled } from '../server/engine.ts';
import type { Engines } from '../shared/protocol.ts';

test('szuka Claude Code jak terminal: pierwsze z PATH, które naprawdę działa', { skip: process.platform === 'win32' && 'skrypty powłoki' }, async (t) => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'agentholm-silnik-')));
  t.after(() => rm(base, { recursive: true }));
  const put = async (name: string, script: string, mode = 0o755) => {
    await mkdir(join(base, name));
    await writeFile(join(base, name, 'claude'), script);
    await chmod(join(base, name, 'claude'), mode);
    return join(base, name);
  };
  const broken = await put('zepsute', '#!/bin/sh\nexit 1\n');
  const locked = await put('bez-prawa', '#!/bin/sh\necho 1.0.0\n', 0o644);
  const good = await put('dobre', '#!/bin/sh\necho "9.8.7 (Claude Code)"\n');
  const PATH = [join(base, 'nie-ma'), broken, locked, good].join(delimiter);
  assert.deepEqual(await findInstalled({ PATH }), { version: '9.8.7', path: join(good, 'claude') });

  // Aktualizacja podmienia cel dowiązania, więc zapamiętujemy dowiązanie. Skrypt z npm SDK pozna tylko po końcówce.
  const linked = join(base, 'dowiazane');
  await mkdir(linked);
  await symlink(join(good, 'claude'), join(linked, 'claude'));
  assert.equal((await findInstalled({ PATH: linked }))?.path, join(linked, 'claude'));
  const npm = join(base, 'npm');
  await mkdir(npm);
  await writeFile(join(npm, 'cli.js'), '#!/bin/sh\necho 2.0.0\n');
  await chmod(join(npm, 'cli.js'), 0o755);
  await symlink(join(npm, 'cli.js'), join(npm, 'claude'));
  assert.equal((await findInstalled({ PATH: npm }))?.path, join(npm, 'cli.js'));
});

test('wybór silnika: domyślnie Twoje Claude Code, a gdy go nie ma, wbudowane', () => {
  const installed = { version: '2', path: '/bin/claude' };
  const path = (patch: Partial<Engines>) => enginePath({ chosen: 'installed', installed, bundled: '1', ...patch });
  assert.equal(path({}), '/bin/claude');
  assert.equal(path({ chosen: 'bundled' }), undefined);
  assert.equal(path({ chosen: 'bundled', bundled: null }), '/bin/claude', 'gra zainstalowana bez wbudowanego');
  assert.equal(path({ installed: null }), undefined);
});
