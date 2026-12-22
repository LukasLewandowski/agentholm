import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { AgentState, ServerMessage } from '../shared/protocol.ts';
import { locationForTool, toolLabel } from '../shared/tools.ts';
import { AgentRegistry } from '../server/registry.ts';

let clock: number;
let sent: ServerMessage[];
let registry: AgentRegistry;

beforeEach(() => {
  clock = 1_000_000;
  sent = [];
  registry = new AgentRegistry({ emit: (m) => sent.push(structuredClone(m)), now: () => clock });
});

const send = (hook_event_name: string, extra: Record<string, unknown> = {}) =>
  registry.handle({ session_id: 's1', hook_event_name, ...extra });
const agents = () => registry.snapshot().agents;
const agent = (id = 's1'): AgentState => {
  const found = agents().find((a) => a.id === id);
  assert.ok(found, `brak agenta ${id}`);
  return found;
};

test('narzędzia prowadzą do właściwych budynków', () => {
  for (const t of ['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch']) assert.equal(locationForTool(t), 'library');
  for (const t of ['Edit', 'Write', 'MultiEdit']) assert.equal(locationForTool(t), 'forge');
  assert.equal(locationForTool('Bash'), 'arena');
  assert.equal(locationForTool('Agent'), 'portal');
  assert.equal(locationForTool('mcp__x__y'), 'library');
  assert.equal(toolLabel('mcp__playwright__browser_click'), 'playwright: browser click');
});

test('odrzuca niepoprawne zdarzenia', () => {
  for (const bad of [null, 'x', [], {}, { session_id: 's' }, { hook_event_name: 'Stop' }]) {
    assert.equal(registry.handle(bad).ok, false);
  }
  assert.equal(agents().length, 0);
});

test('praca, namysł, odpoczynek', () => {
  send('PreToolUse', { tool_name: 'Edit', cwd: '/home/ja/moj-projekt', tool_input: { file_path: '/a/b/c.ts' } });
  assert.equal(agent().name, 'moj-projekt');
  assert.equal(agent().status, 'working');
  assert.equal(agent().location, 'forge');
  assert.equal(agent().detail, 'c.ts');

  send('PostToolUse', { tool_name: 'Edit', tool_input: { file_path: '/a/b/c.ts' } });
  assert.equal(agent().status, 'thinking');
  assert.equal(agent().location, 'forge');

  send('Stop');
  assert.equal(agent().status, 'idle');
  assert.equal(agent().location, 'tavern');
  assert.equal(agent().tool, 'Edit');
});

test('po 30 s ciszy agent przechodzi w idle, ani chwili wcześniej', () => {
  send('PreToolUse', { tool_name: 'Bash' });
  send('PostToolUse', { tool_name: 'Bash' });
  clock += 29_999;
  registry.tick();
  assert.equal(agent().status, 'thinking');
  clock += 1;
  sent.length = 0;
  registry.tick();
  assert.equal(agent().status, 'idle');
  assert.equal(agent().location, 'tavern');
  assert.equal(sent.length, 1);
  registry.tick();
  assert.equal(sent.length, 1, 'idle rozgłaszane tylko raz');
});

test('wykrzyknik trwa do rozstrzygnięcia zgody, także po 30 s ciszy', () => {
  send('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'rm x' } });
  send('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'rm x' } });
  assert.equal(agent().status, 'waiting');
  assert.equal(agent().location, 'arena');

  clock += 5;
  send('PreToolUse', { tool_name: 'Read' });
  send('PostToolUse', { tool_name: 'Read' });
  assert.equal(agent().attention, true, 'równoległe narzędzie nie kasuje prośby');

  clock += 31_000;
  registry.tick();
  assert.equal(agent().status, 'waiting');
  assert.equal(agent().location, 'arena', 'czeka tam, gdzie poprosił');
  assert.equal(agent().attention, true);

  send('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'rm x' } });
  assert.equal(agent().attention, false);
  assert.equal(agent().status, 'thinking');
});

test('odmowa zgody: następne narzędzie kasuje wykrzyknik', () => {
  send('PermissionRequest', { tool_name: 'Bash' });
  clock += 3000;
  send('PreToolUse', { tool_name: 'Read' });
  assert.equal(agent().attention, false);
  assert.equal(agent().status, 'working');
});

test('Notification daje wykrzyknik z wiadomością', () => {
  send('Notification', { message: 'Claude czeka' });
  assert.equal(agent().attention, true);
  assert.equal(agent().message, 'Claude czeka');
  assert.equal(agent().location, 'tavern');
});

const push = { tool_name: 'Bash', tool_input: { command: 'git push --force', description: 'Push branch to remote' } };

test('prośba o zgodę pokazuje polecenie, a nie jego opis', () => {
  send('PreToolUse', push);
  assert.equal(agent().detail, 'Push branch to remote');
  send('PermissionRequest', push);
  assert.equal(agent().message, 'Prosi o zgodę: Bash: git push --force');
});

test('spóźnione permission_prompt nie zaciera treści prośby ani nie rusza agenta z miejsca', () => {
  send('PreToolUse', push);
  send('PermissionRequest', push);
  clock += 6000;
  send('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission' });
  assert.equal(agent().message, 'Prosi o zgodę: Bash: git push --force');
  assert.equal(agent().location, 'arena');

  send('PostToolUse', push);
  assert.equal(agent().attention, false);
});

test('permission_prompt bez PermissionRequest (sieć w sandboksie) gaśnie razem z narzędziem', () => {
  send('PreToolUse', push);
  clock += 6000;
  send('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission' });
  assert.equal(agent().attention, true);
  assert.equal(agent().location, 'arena');
  send('PostToolUse', push);
  assert.equal(agent().attention, false);
});

test('powiadomienia, które na nikogo nie czekają, nie dają wykrzyknika', () => {
  send('Stop');
  clock += 60_000;
  for (const notification_type of ['idle_prompt', 'auth_success', 'agent_completed', 'typ_z_przyszlosci']) {
    send('Notification', { notification_type, message: 'cokolwiek' });
    assert.equal(agent().attention, false, notification_type);
    assert.equal(agent().status, 'idle', notification_type);
  }
  send('Notification', { notification_type: 'elicitation_dialog', message: 'Serwer MCP pyta' });
  assert.equal(agent().attention, true);
});

test('prośba bez odpowiedzi czeka całą noc, ale nie wiecznie', () => {
  send('PermissionRequest', push);
  clock += 11 * 3_600_000;
  registry.tick();
  assert.equal(agent().attention, true);
  clock += 3_600_000;
  registry.tick();
  assert.equal(agents().length, 0);
});

test('długie narzędzie to praca, aż do limitu 10 minut', () => {
  send('PreToolUse', { tool_name: 'Bash', tool_use_id: 't1', tool_input: { command: 'npm run e2e' } });
  clock += 10 * 60_000 - 1;
  registry.tick();
  assert.equal(agent().status, 'working');
  assert.equal(agent().location, 'arena');
  clock += 1;
  registry.tick();
  assert.equal(agent().status, 'idle');
});

test('równoległe narzędzia: po końcu jednego agent wraca do tego, które trwa', () => {
  send('PreToolUse', { tool_name: 'Bash', tool_use_id: 't1', tool_input: { command: 'npm test' } });
  send('PreToolUse', { tool_name: 'Read', tool_use_id: 't2', tool_input: { file_path: '/a.ts' } });
  assert.equal(agent().location, 'library');
  send('PostToolUse', { tool_name: 'Read', tool_use_id: 't2', tool_input: { file_path: '/a.ts' } });
  assert.deepEqual([agent().status, agent().location, agent().tool, agent().detail], ['working', 'arena', 'Bash', 'npm test']);
  send('PostToolUse', { tool_name: 'Bash', tool_use_id: 't1', tool_input: { command: 'npm test' } });
  assert.equal(agent().status, 'thinking');
});

test('dwa takie same wywołania naraz liczą się osobno', () => {
  for (const tool_use_id of ['t1', 't2']) send('PreToolUse', { tool_name: 'WebSearch', tool_use_id });
  send('PostToolUse', { tool_name: 'WebSearch', tool_use_id: 't1' });
  assert.equal(agent().status, 'working');
  send('PostToolUse', { tool_name: 'WebSearch', tool_use_id: 't2' });
  assert.equal(agent().status, 'thinking');
});

test('narzędzie zablokowane bez PostToolUse nie udaje pracy po następnym', () => {
  send('PreToolUse', { tool_name: 'Bash', tool_use_id: 'odmowa', tool_input: { command: 'rm x' } });
  clock += 3000;
  send('PreToolUse', { tool_name: 'Read', tool_use_id: 't2' });
  send('PostToolUse', { tool_name: 'Read', tool_use_id: 't2' });
  assert.equal(agent().status, 'thinking');
});

test('bohater nie znika ani nie odpoczywa, dopóki pracuje jego subagent', () => {
  send('PreToolUse', { tool_name: 'Agent', tool_use_id: 't1' });
  for (let minute = 0; minute < 45; minute++) {
    send('PreToolUse', { agent_id: 'a1', tool_name: 'Grep', tool_use_id: `g${minute}` });
    clock += 60_000;
    registry.tick();
  }
  assert.equal(agent('s1').status, 'working');
  assert.equal(agent('s1').location, 'portal');

  clock += 30 * 60_000;
  registry.tick();
  registry.tick();
  assert.equal(agents().length, 0, 'gdy ucichnie cała sesja, znikają oboje');
});

test('subagent dziedziczy kolor sesji i znika po SubagentStop', () => {
  send('SessionStart');
  registry.handle({ session_id: 's2', hook_event_name: 'SessionStart' });
  send('PreToolUse', { agent_id: 'a1', agent_type: 'Explore', tool_name: 'Grep' });
  const unit = agent('s1:a1');
  assert.equal(unit.kind, 'unit');
  assert.equal(unit.species, 'eye');
  assert.equal(unit.color, agent('s1').color);
  assert.notEqual(agent('s1').color, agent('s2').color);
  assert.notEqual(agent('s1').species, agent('s2').species);

  send('SubagentStop', { agent_id: 'a1' });
  assert.deepEqual(agents().map((a) => a.id), ['s1', 's2']);
  assert.ok(sent.some((m) => m.type === 'remove' && m.id === 's1:a1'));
});

test('SubagentStop nieznanego agenta wewnętrznego nie tworzy stwora ani nie usuwa sesji', () => {
  send('SessionStart');
  assert.equal(send('SubagentStop', { agent_id: 'podpowiedz', agent_type: '' }).ok, true);
  assert.equal(send('SubagentStop').ok, true);
  assert.deepEqual(agents().map((a) => a.id), ['s1']);
});

test('SessionEnd zabiera bohatera razem z jego stworami', () => {
  send('SessionStart');
  send('PreToolUse', { agent_id: 'a1', tool_name: 'Read' });
  registry.handle({ session_id: 's2', hook_event_name: 'SessionStart' });
  send('SessionEnd');
  assert.deepEqual(agents().map((a) => a.id), ['s2']);
});

test('kompaktowanie kontekstu nie przerywa pracy, porzucona sesja znika', () => {
  send('PreToolUse', { tool_name: 'Edit' });
  send('SessionStart', { source: 'compact' });
  assert.equal(agent().status, 'working');
  clock += 30 * 60_000;
  registry.tick();
  assert.equal(agents().length, 0);
});

test('siedem sesji to siedmiu różnych bohaterów, a pierwszy nie jest zawsze ten sam', () => {
  for (let i = 0; i < 7; i++) registry.handle({ session_id: `sesja-${i}`, hook_event_name: 'SessionStart' });
  assert.equal(new Set(agents().map((a) => a.species)).size, 7);

  const first = new Set(Array.from({ length: 30 }, (_, i) => {
    const fresh = new AgentRegistry({ emit: () => {}, now: () => clock });
    fresh.handle({ session_id: `sesja-${i}`, hook_event_name: 'SessionStart' });
    return fresh.snapshot().agents[0]!.species;
  }));
  assert.ok(first.size > 3, `tylko ${[...first]}`);
});
