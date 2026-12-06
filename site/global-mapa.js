const ns = 'http://www.w3.org/2000/svg';
const names = new Intl.DisplayNames(['pt-BR'], {type: 'region'});
const number = new Intl.NumberFormat('pt-BR');
const pale = [182, 210, 243];
const dark = [18, 58, 129];

function svg(tag, attributes) {
  const element = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export function colorFor(count, max) {
  if (!count) return '#e7edf3';
  const intensity = max <= 1 ? 1 : Math.sqrt((count - 1) / (max - 1));
  return `rgb(${pale.map((value, index) => Math.round(value + (dark[index] - value) * intensity)).join(',')})`;
}

export async function mountMap(container, onSelect) {
  const response = await fetch('global-mapa.json');
  if (!response.ok) throw new Error(`Cartografia: HTTP ${response.status}`);
  const shapes = await response.json();
  const map = svg('svg', {viewBox: '0 0 1000 455', class: 'global-svg', role: 'group', 'aria-label': 'Mapa-múndi de coautorias'});
  const entries = shapes.map(shape => {
    const {codigo: code, nome, d} = shape;
    const path = svg('path', {d, 'fill-rule': 'evenodd', class: 'global-territorio'});
    const title = svg('title', {});
    const label = code ? names.of(code) : nome;
    path.append(title);
    path.addEventListener('click', () => {
      if (path.getAttribute('role') === 'button') onSelect(code);
    });
    path.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(code);
      }
    });
    map.append(path);
    return {code, path, title, label};
  });
  container.replaceChildren(map);

  return (counts, selected) => {
    const max = Math.max(0, ...counts.values());
    for (const {code, path, title, label} of entries) {
      const count = counts.get(code) ?? 0;
      const active = count > 0;
      title.textContent = code === 'BR' ? 'Brasil · IFSC' : `${label} · ${number.format(count)} ${count === 1 ? 'trabalho' : 'trabalhos'}`;
      path.setAttribute('fill', code === 'BR' ? '#fae6c9' : colorFor(count, max));
      path.classList.toggle('global-selecionado', active && selected === code);
      if (active) {
        path.setAttribute('role', 'button');
        path.setAttribute('tabindex', '0');
        path.setAttribute('aria-label', title.textContent);
        path.setAttribute('aria-pressed', String(selected === code));
      } else {
        for (const attr of ['role', 'tabindex', 'aria-label', 'aria-pressed']) path.removeAttribute(attr);
      }
    }
    return max;
  };
}
