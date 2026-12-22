import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { Marked } from 'marked';
import { button } from './dom.ts';

const marked = new Marked({ gfm: true });

/**
 * Odpowiedzi agentów mogą cytować cudze strony i pliki, więc HTML zawsze przechodzi przez DOMPurify.
 * Obrazki z sieci blokuje dodatkowo CSP serwera.
 */
export function markdown(text: string): DocumentFragment {
  const html = marked.parse(text, { async: false });
  const fragment = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style', 'id'] }) ?? new DocumentFragment();
  // Cudze klasy mogłyby udawać części gry, np. okno zgody. Zostaje tylko język kodu.
  for (const node of fragment.querySelectorAll('[class]')) if (!/^language-[\w+#-]+$/.test(node.className)) node.removeAttribute('class');
  for (const code of fragment.querySelectorAll<HTMLElement>('pre code')) {
    const source = code.textContent;
    hljs.highlightElement(code);
    const copy = button('Kopiuj', null, () => void navigator.clipboard.writeText(source).then(() => {
      copy.textContent = 'Skopiowano';
      setTimeout(() => { copy.textContent = 'Kopiuj'; }, 1500);
    }), 'copy');
    code.parentElement!.append(copy);
  }
  for (const link of fragment.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  return fragment;
}
