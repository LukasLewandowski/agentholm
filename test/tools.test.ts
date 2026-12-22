import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASKS_HUMAN, clip, describeInput, locationForTool } from '../shared/tools.ts';

test('opis narzędzia: plik, domena, polecenie', () => {
  assert.equal(describeInput({ file_path: '/bardzo/dluga/sciezka/main.ts', content: 'x' }), 'main.ts');
  assert.equal(describeInput({ file_path: 'C:\\projekt\\main.ts' }), 'main.ts');
  assert.equal(describeInput({ url: 'https://example.com/a?token=abc' }), 'example.com');
  assert.equal(describeInput({ command: 'npm test', description: 'Testy' }), 'Testy');
  assert.equal(describeInput({ command: 'npm\n  test' }), 'npm test');
});

test('opis nie zdradza treści plików ani promptów', () => {
  assert.equal(describeInput({ content: 'tajne', prompt: 'tajne', new_string: 'tajne' }), null);
  for (const junk of [null, undefined, 'tekst', 7, {}, { file_path: 3 }]) assert.equal(describeInput(junk), null);
});

test('długie opisy są przycinane', () => {
  assert.equal(clip('a'.repeat(200)).length, 90);
  assert.ok(clip('a'.repeat(200)).endsWith('…'));
  assert.equal(clip('krótki'), 'krótki');
});

test('pytania do człowieka prowadzą do tawerny, subagent do portalu', () => {
  for (const tool of ASKS_HUMAN) assert.equal(locationForTool(tool), 'tavern');
  assert.equal(locationForTool('Agent'), 'portal');
  assert.equal(locationForTool('Task'), 'portal');
});
