import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { hookSettings } from '../hooks/settings.ts';

const commands = (json: string): string[] =>
  Object.values(JSON.parse(json).hooks as Record<string, { hooks: { command: string }[] }[]>).flatMap((entries) => entries.flatMap((e) => e.hooks.map((h) => h.command)));

test('generator wstawia ścieżkę do każdego hooka, także ze spacją i apostrofem', () => {
  for (const [variant, count] of [['basic', 6], ['full', 13]] as const) {
    const found = commands(hookSettings(variant, "/tmp/moje 'gry'/agentholm"));
    assert.equal(found.length, count);
    for (const command of found) {
      assert.equal(execFileSync('sh', ['-c', `printf %s ${command}`], { encoding: 'utf8' }), "/tmp/moje 'gry'/agentholm/hooks/send-event.sh");
    }
  }
});

test('wygenerowany hook uruchamia prawdziwy skrypt i niczego nie wypisuje', () => {
  const [command] = commands(hookSettings('basic'));
  const env = { ...process.env, AGENTHOLM_URL: 'http://127.0.0.1:9' };
  assert.equal(execFileSync('sh', ['-c', command!], { input: '{}', encoding: 'utf8', env }), '');
});
