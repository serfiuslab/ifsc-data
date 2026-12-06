const namespace = 'http://www.w3.org/2000/svg';
const width = 920;
const height = 600;
const layoutCache = new WeakMap();
const collator = new Intl.Collator('pt-BR');

function svgElement(tag, attributes, text) {
  const item = document.createElementNS(namespace, tag);
  for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, String(value));
  if (text !== undefined) item.textContent = text;
  return item;
}

function nodeRadius(publications) {
  return 5 + Math.min(7, Math.sqrt(publications) / 2.8);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function forceLayout(nodes, edges) {
  const ordered = [...nodes].sort((a, b) =>
    collator.compare(a.grupos[0] ?? '', b.grupos[0] ?? '') || collator.compare(a.nome, b.nome) || a.id - b.id);
  const active = new Set(edges.flatMap(edge => [edge.a, edge.b]));
  const connected = ordered.filter(node => active.has(node.id));
  const isolated = ordered.filter(node => !active.has(node.id));
  const positions = new Map();
  const maxGraphY = isolated.length ? height - 115 : height - 25;
  const centerY = (maxGraphY + 25) / 2;

  const moving = connected.map((node, index) => {
    const angle = index / connected.length * 2 * Math.PI;
    const point = {
      x: width / 2 + Math.cos(angle) * width * 0.36,
      y: centerY + Math.sin(angle) * (maxGraphY - 25) * 0.37,
      vx: 0,
      vy: 0,
      radius: nodeRadius(node.publicacoes),
    };
    positions.set(node.id, point);
    return point;
  });

  const springs = edges.map(edge => ({
    from: positions.get(edge.a),
    to: positions.get(edge.b),
    length: 78 - Math.min(32, Math.log1p(edge.total) * 6),
    strength: 0.009 + Math.min(0.022, Math.log1p(edge.total) * 0.004),
  }));

  for (let step = 0; step < 115; step++) {
    const cooling = 1 - step / 135;
    for (let i = 0; i < moving.length; i++) {
      const from = moving[i];
      for (let j = i + 1; j < moving.length; j++) {
        const to = moving[j];
        const dx = to.x - from.x || 0.01;
        const dy = to.y - from.y;
        const distance = Math.max(0.2, Math.hypot(dx, dy));
        const spacing = from.radius + to.radius + 7;
        const force = Math.min(4, 950 / (distance * distance)) + Math.max(0, spacing - distance) * 0.11;
        const fx = dx / distance * force;
        const fy = dy / distance * force;
        from.vx -= fx;
        from.vy -= fy;
        to.vx += fx;
        to.vy += fy;
      }
    }
    for (const {from, to, length, strength} of springs) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.max(0.2, Math.hypot(dx, dy));
      const factor = (distance - length) * strength / distance;
      from.vx += dx * factor;
      from.vy += dy * factor;
      to.vx -= dx * factor;
      to.vy -= dy * factor;
    }
    for (const point of moving) {
      point.vx = (point.vx + (width / 2 - point.x) * 0.0025) * 0.79;
      point.vy = (point.vy + (centerY - point.y) * 0.003) * 0.79;
      point.x = clamp(point.x + point.vx * cooling, 26, width - 26);
      point.y = clamp(point.y + point.vy * cooling, 26, maxGraphY);
    }
  }

  const columns = connected.length ? 27 : 12;
  const rows = Math.ceil(isolated.length / columns);
  for (const [index, node] of isolated.entries()) {
    const row = Math.floor(index / columns);
    const columnsInRow = Math.min(columns, isolated.length - row * columns);
    const spacing = Math.min(60, (width - 70) / columns);
    positions.set(node.id, {
      x: width / 2 + ((index % columns) - (columnsInRow - 1) / 2) * spacing,
      y: connected.length ? height - 58 + (row - (rows - 1) / 2) * 27 :
        height / 2 + (row - (rows - 1) / 2) * 48,
      radius: nodeRadius(node.publicacoes),
    });
  }

  return {ordered, active, positions};
}

function getLayout(container, nodes, edges) {
  const fingerprint = JSON.stringify([
    nodes.map(node => [node.id, node.publicacoes, node.grupos[0]]),
    edges.map(edge => [edge.a, edge.b, edge.total]),
  ]);
  const previous = layoutCache.get(container);
  if (previous?.fingerprint === fingerprint) return previous.layout;
  const layout = forceLayout(nodes, edges);
  layoutCache.set(container, {fingerprint, layout});
  return layout;
}

function createTooltip(graph) {
  const tooltip = svgElement('g', {visibility: 'hidden', 'aria-hidden': 'true', 'pointer-events': 'none'});
  const backdrop = svgElement('rect', {height: 31, rx: 6, fill: '#142750'});
  const label = svgElement('text', {x: 11, y: 20, fill: '#fff', 'font-size': 14, 'font-weight': 650});
  tooltip.append(backdrop, label);
  return {
    show(name, point) {
      graph.append(tooltip);
      tooltip.setAttribute('visibility', 'visible');
      label.textContent = name;
      const labelWidth = Math.ceil(label.getComputedTextLength()) + 22;
      const x = clamp(point.x - labelWidth / 2, 4, width - labelWidth - 4);
      const y = point.y < 59 ? point.y + 17 : point.y - 46;
      backdrop.setAttribute('width', String(labelWidth));
      tooltip.setAttribute('transform', `translate(${x} ${y})`);
    },
    hide() {
      tooltip.setAttribute('visibility', 'hidden');
    },
  };
}

function bindNavigation(svg, buttons, current) {
  const setCurrent = button => {
    current?.setAttribute('tabindex', '-1');
    current = button;
    current.setAttribute('tabindex', '0');
  };

  svg.addEventListener('focusin', event => {
    if (buttons.includes(event.target)) setCurrent(event.target);
  });

  svg.addEventListener('keydown', event => {
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    let next;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (index + 1) % buttons.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (index - 1 + buttons.length) % buttons.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = buttons.length - 1;
        break;
      case ' ':
      case 'Enter':
        event.preventDefault();
        current.dispatchEvent(new Event('click'));
        return;
      default:
        return;
    }
    event.preventDefault();
    setCurrent(buttons[next]);
    buttons[next].focus();
  });
}

export function drawNetwork(container, nodes, edges, selected, onSelect) {
  const focused = container.contains(document.activeElement) ? document.activeElement.dataset.docente : undefined;
  if (!nodes.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Nenhum docente corresponde aos filtros.';
    container.replaceChildren(empty);
    return;
  }

  const valid = new Set(nodes.map(node => node.id));
  const links = edges.filter(edge => valid.has(edge.a) && valid.has(edge.b));
  const {ordered, active, positions} = getLayout(container, nodes, links);
  const names = new Map(nodes.map(node => [node.id, node.nome]));
  const neighbors = new Set([selected]);
  const collaborations = new Map();
  for (const edge of links) {
    collaborations.set(edge.a, (collaborations.get(edge.a) ?? 0) + 1);
    collaborations.set(edge.b, (collaborations.get(edge.b) ?? 0) + 1);
    if (edge.a === selected || edge.b === selected) {
      neighbors.add(edge.a);
      neighbors.add(edge.b);
    }
  }

  const svg = svgElement('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: 'group',
    'aria-label': 'Rede de coautoria. Use as setas para navegar entre docentes e Enter para selecionar.',
    class: 'rede-svg',
  });
  svg.style.cssText = 'display:block;width:100%;min-width:560px;height:auto;';

  const lines = svgElement('g', {'aria-hidden': 'true'});
  for (const edge of links) {
    const from = positions.get(edge.a);
    const to = positions.get(edge.b);
    const highlighted = selected === edge.a || selected === edge.b;
    const line = svgElement('line', {
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      stroke: highlighted ? '#b75309' : '#46629a',
      'stroke-width': (highlighted ? 1.1 : 0.45) + Math.log1p(edge.total) * 0.45,
      opacity: selected === null ? 0.29 : highlighted ? 0.82 : 0.06,
    });
    line.append(svgElement('title', {}, `${names.get(edge.a)} e ${names.get(edge.b)} · ${edge.total} em coautoria`));
    lines.append(line);
  }
  svg.append(lines);

  const tooltip = createTooltip(svg);
  const buttons = [];
  const defaultId = valid.has(selected) ? selected : ordered[0].id;
  for (const node of ordered) {
    const point = positions.get(node.id);
    const selectedNode = node.id === selected;
    const senior = node.categoria === 'sênior';
    const muted = selected !== null && !neighbors.has(node.id);
    const attrs = {
      transform: `translate(${point.x} ${point.y})`,
      role: 'button',
      tabindex: node.id === defaultId ? '0' : '-1',
      'aria-pressed': selectedNode,
      'aria-label': `${node.nome} · ${node.publicacoes} publicações · ${collaborations.get(node.id) ?? 0} coautores na rede`,
      'data-docente': node.id,
      class: 'rede-no',
    };
    const button = svgElement('g', attrs);
    button.style.cursor = 'pointer';
    const fill = active.has(node.id) ? (senior ? '#b65314' : '#315990') : '#758399';
    button.append(
      svgElement('circle', {r: Math.max(13, point.radius + 4), fill: 'transparent'}),
      svgElement('circle', {
        r: point.radius,
        fill,
        stroke: '#ffffff',
        'stroke-width': 1.35,
        opacity: muted ? 0.28 : 1,
      }),
    );
    if (selectedNode) {
      button.append(svgElement('circle', {r: point.radius + 3, fill: 'none', stroke: '#b65314', 'stroke-width': 2}));
    }
    button.addEventListener('click', () => onSelect(node.id));
    button.addEventListener('pointerenter', () => tooltip.show(node.nome, point));
    button.addEventListener('pointerleave', () => {
      if (document.activeElement !== button) tooltip.hide();
    });
    button.addEventListener('focus', () => tooltip.show(node.nome, point));
    button.addEventListener('blur', tooltip.hide);
    buttons.push(button);
    svg.append(button);
  }
  const current = buttons.find(button => Number(button.dataset.docente) === defaultId);
  bindNavigation(svg, buttons, current);
  container.replaceChildren(svg);

  if (focused !== undefined) {
    const restore = buttons.find(button => button.dataset.docente === focused) ?? current;
    restore?.focus({preventScroll: true});
  }
}
