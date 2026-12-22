import type { Preview } from '../../shared/protocol.ts';
import { diffLines } from './diff.ts';
import { el } from './dom.ts';
import { markdown } from './markdown.ts';

const SIGN = { same: ' ', del: '−', add: '+', gap: '⋯' };

/** Co dokładnie agent chce zrobić albo zrobił. Pytania mają własny formularz w petition.ts. */
export function renderPreview(preview: Exclude<Preview, { kind: 'questions' }>): HTMLElement {
  switch (preview.kind) {
    case 'command': {
      const box = el('div', 'command', el('pre', '', preview.command));
      if (preview.note) box.prepend(el('p', 'note', preview.note));
      return box;
    }
    case 'diff': {
      const table = el('div', 'diff');
      for (const { kind, text } of diffLines(preview.before, preview.after)) {
        table.append(el('div', kind, el('span', 'sign', SIGN[kind]), el('span', 'line', text)));
      }
      return el('div', 'change', el('p', 'file', preview.file), table);
    }
    case 'plan': return el('div', 'prose', markdown(preview.markdown));
    case 'raw': return el('div', 'command', el('pre', '', preview.text));
  }
}
