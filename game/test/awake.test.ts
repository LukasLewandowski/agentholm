import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { macAwake } from '../server/awake.ts';
import { until } from './helpers.ts';

test('na Macu działa jeden strażnik naraz, przywiązany do procesu gry, a gdzie indziej żaden', { timeout: 10_000 }, async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'agentholm-awake-'));
  t.after(() => rm(folder, { recursive: true }));
  const [command, log] = [join(folder, 'caffeinate'), join(folder, 'log')];
  await writeFile(command, `#!/bin/sh\necho "$$ $@" >> "${log}"\nexec sleep 20\n`);
  await chmod(command, 0o755);
  const calls = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);
  const count = async (n: number) => { while ((await calls()).length < n) await new Promise((done) => setTimeout(done, 5)); };
  const alive = (pid: number) => { try { return process.kill(pid, 0); } catch { return false; } };

  macAwake('linux', command)(true);
  const hold = macAwake('darwin', command);
  hold(false);
  hold(true);
  hold(true);
  await count(1);
  const [first] = await calls();
  const pid = Number(first!.split(' ')[0]);
  assert.equal(first, `${pid} -i -w ${process.pid}`);
  hold(false);
  await until(() => !alive(pid));
  hold(true);
  await count(2);
  hold(false);
  assert.equal((await calls()).length, 2);
});

test('brak programu nie wywraca gry', async () => {
  const hold = macAwake('darwin', '/nie/ma/takiego');
  hold(true);
  await new Promise((done) => setTimeout(done, 50));
  hold(false);
});
