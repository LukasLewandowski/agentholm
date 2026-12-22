import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { LocationId } from '../shared/protocol.ts';
import { Demo } from '../server/demo.ts';
import { AgentRegistry } from '../server/registry.ts';

test('scenariusz demo: trzech bohaterów, dwa stwory, prośba o zgodę i powrót do ogniska', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let now = 1_000_000;
    const registry = new AgentRegistry({ emit: () => {}, now: () => now });
    const demo = new Demo((event) => { registry.handle(event); });
    const forward = (seconds: number) => {
      for (let i = 0; i < seconds * 10; i++) {
        now += 100;
        mock.timers.tick(100);
      }
      registry.tick();
    };
    const who = () => registry.snapshot().agents.map((a) => a.name).sort();
    const place = (name: string): LocationId | undefined => registry.snapshot().agents.find((a) => a.name === name)?.location;

    demo.start();
    forward(6);
    assert.deepEqual(who(), ['Kowal', 'Mag', 'Rycerz']);
    assert.deepEqual([place('Mag'), place('Kowal'), place('Rycerz')], ['library', 'forge', 'arena']);

    forward(18);
    assert.ok(who().includes('Explore'));
    assert.equal(registry.snapshot().agents.find((a) => a.name === 'Rycerz')!.attention, true);

    forward(11);
    assert.ok(who().includes('code-reviewer'));
    assert.equal(registry.snapshot().agents.find((a) => a.name === 'Rycerz')!.attention, false);

    forward(17);
    assert.equal(place('Mag'), 'tavern');
    assert.equal(registry.snapshot().agents.find((a) => a.name === 'Mag')!.attention, true);

    forward(13);
    assert.deepEqual(who(), ['Kowal', 'Mag', 'Rycerz']);
    assert.ok(registry.snapshot().agents.every((a) => a.location === 'tavern'));

    forward(60);
    assert.deepEqual(who(), []);
  } finally {
    mock.timers.reset();
  }
});

test('ponowne kliknięcie zaczyna demo od nowa, zamiast mieszać dwa przebiegi', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const sent: unknown[] = [];
    const demo = new Demo((event) => sent.push(event.hook_event_name));
    demo.start();
    mock.timers.tick(2000);
    demo.start();
    sent.length = 0;
    mock.timers.tick(2000);
    assert.deepEqual(sent, ['SessionStart', 'SessionStart', 'SessionStart']);
    demo.stop();
    mock.timers.tick(200_000);
    assert.equal(sent.length, 3);
  } finally {
    mock.timers.reset();
  }
});
