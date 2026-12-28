import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { followSystem, tr } from '../shared/lang.ts';

const ROOT = join(import.meta.dirname, '..');
const PLACEHOLDER = '/path/to/agentholm/hooks/send-event.sh';

/** Szablon hooków z prawdziwą ścieżką do skryptu na tym komputerze. */
export function hookSettings(variant: 'basic' | 'full', root = ROOT): string {
  const template = readFileSync(join(ROOT, variant === 'full' ? 'claude-settings-snippet.full.json' : 'claude-settings-snippet.json'), 'utf8');
  // Apostrofy, bo hook uruchamia powłoka, a ścieżka może mieć spacje.
  const command = `'${join(root, 'hooks/send-event.sh').replaceAll("'", "'\\''")}'`;
  return template.replaceAll(PLACEHOLDER, JSON.stringify(command).slice(1, -1));
}

if (import.meta.main) {
  const file = join(ROOT, 'claude-settings.local.json');
  writeFileSync(file, hookSettings(process.argv.includes('--basic') ? 'basic' : 'full'));
  followSystem();
  console.log(tr(`Zapisano ${file}

Jedna sesja, bez zmian w ustawieniach:
  claude --settings '${file}'

Na stałe: przenieś klucz "hooks" z tego pliku do ~/.claude/settings.json
(albo do $CLAUDE_CONFIG_DIR/settings.json, jeśli używasz tej zmiennej).`, `Saved ${file}

One session, without touching your settings:
  claude --settings '${file}'

To keep it: move the "hooks" key from this file to ~/.claude/settings.json
(or to $CLAUDE_CONFIG_DIR/settings.json, if you use that variable).`));
}
