export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** Przycisk z podpowiedzią klawisza. */
export function button(label: string, key: string | null, onClick: () => void, className = ''): HTMLButtonElement {
  const node = el('button', className, label);
  node.type = 'button';
  if (key) node.append(' ', el('kbd', '', key));
  node.onclick = onClick;
  return node;
}
