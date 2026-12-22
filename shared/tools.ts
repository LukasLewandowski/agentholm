import type { LocationId } from './protocol.ts';

/** Które narzędzie prowadzi do którego budynku. Tu dopisuj własne. */
const TOOL_LOCATION: Record<string, LocationId> = {
  Read: 'library',
  Grep: 'library',
  Glob: 'library',
  WebSearch: 'library',
  WebFetch: 'library',

  Edit: 'forge',
  Write: 'forge',
  MultiEdit: 'forge',
  NotebookEdit: 'forge',

  Bash: 'arena',
  PowerShell: 'arena',

  // Przywołanie subagenta. Starsze wersje Claude Code nazywały to narzędzie "Task".
  Agent: 'portal',
  Task: 'portal',

  AskUserQuestion: 'tavern',
  ExitPlanMode: 'tavern',
};

/** Te narzędzia same z siebie czekają na człowieka, więc od razu dostają wykrzyknik. */
export const ASKS_HUMAN = new Set(['AskUserQuestion', 'ExitPlanMode']);

/** Nieznane narzędzia (Skill, ToolSearch, mcp__*) to zwykle sięganie po wiedzę. */
export function locationForTool(tool: string): LocationId {
  return TOOL_LOCATION[tool] ?? 'library';
}

/** mcp__playwright__browser_click → "playwright: browser click" */
export function toolLabel(tool: string): string {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool);
  return mcp ? `${mcp[1]}: ${mcp[2]!.replaceAll('_', ' ')}` : tool;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Krótki opis wywołania. Świadomie nie bierze treści plików ani promptów. */
export function describeInput(input: unknown): string | null {
  if (typeof input !== 'object' || input === null) return null;
  const i = input as Record<string, unknown>;
  const path = str(i.file_path) ?? str(i.notebook_path);
  if (path) return clip(path.split(/[\\/]/).pop() ?? path);
  const url = str(i.url);
  if (url) return clip(URL.canParse(url) ? new URL(url).hostname : url);
  const text = str(i.description) ?? str(i.command) ?? str(i.pattern) ?? str(i.query) ?? str(i.skill);
  return text && clip(text);
}

/** Przy zgodzie liczy się samo polecenie, a nie opis, który dał mu Claude. */
export function describeRequest(input: unknown): string | null {
  const command = typeof input === 'object' && input !== null ? str((input as Record<string, unknown>).command) : null;
  return command ? clip(command, 120) : describeInput(input);
}

export function clip(text: string, max = 90): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
