const PATHS = {
  branch: 'M5 4.6v6.8M5 8.6c4.6 0 6-1 6-3.6M5 2.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4M5 11.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4M11 2.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4',
  green: 'M2.5 8.5 6.4 12.4 13.5 4',
  red: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  pen: 'M3 13l.8-3L11 2.8l2.2 2.2L6 12.2zM9.6 4.2l2.2 2.2',
  gear: 'M8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8M8 1.6v2M8 12.4v2M1.6 8h2M12.4 8h2M3.5 3.5l1.4 1.4M11.1 11.1l1.4 1.4M12.5 3.5l-1.4 1.4M4.9 11.1l-1.4 1.4',
  helm: 'M3 13V7.4C3 4 5.4 2 8 2s5 2 5 5.4V13H9.6V9.4L8 8.4l-1.6 1V13zM8 2v3.6',
  scroll: 'M4 2.6h7.4a1.6 1.6 0 0 1 1.6 1.6v1H4.6M4 2.6A1.4 1.4 0 0 0 4 5.4v6.4A1.6 1.6 0 0 0 5.6 13.4h5.8V5.2M6.4 7.6h3M6.4 9.8h3',
} as const;

/** Drobny znak rysowany kreską w kolorze tekstu. */
export function icon(name: keyof typeof PATHS, label = ''): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', `icon icon-${name}`);
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
