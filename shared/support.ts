import { tr } from './lang.ts';

/** To samo konto stoi w .github/FUNDING.yml, w obu README i na stronie w docs/. */
export const SUPPORT_URL = 'https://buymeacoffee.com/lukaszl';

/** Kubek z parą, rysowany kreską w kolorze tekstu. */
const MUG = ['M3.2 9.4h11v5.8a3.4 3.4 0 0 1-3.4 3.4H6.6a3.4 3.4 0 0 1-3.4-3.4z', 'M14.2 11h1.5a2.3 2.3 0 0 1 0 4.6h-1.5'];
const STEAM = ['M6.4 7c-1.1-1.3 1.1-2.2 0-3.6', 'M10.8 7c-1.1-1.3 1.1-2.2 0-3.6'];

/** Odnośnik „Postaw mi kawę”. Otwiera się obok, więc gra i podgląd działają dalej. Wygląd: support.css. */
export function supportLink(): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'support';
  link.href = SUPPORT_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of [...MUG, ...STEAM]) {
    const path = document.createElementNS(svg.namespaceURI, 'path') as SVGPathElement;
    path.setAttribute('d', d);
    if (STEAM.includes(d)) path.setAttribute('class', 'steam');
    svg.append(path);
  }
  link.append(svg, tr('Postaw mi kawę', 'Buy me a coffee'));
  return link;
}
