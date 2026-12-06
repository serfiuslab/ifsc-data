import { drawNetwork } from './observatorio-rede.js';

const el = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('pt-BR');
const sortNames = new Intl.Collator('pt-BR');
const controls = Object.fromEntries(['docente', 'grupo', 'inicio', 'fim', 'minimo'].map(id => [id, el(id)]));
const pageSize = 20;
let roster, people, data, nodes, edges;
let selected = null;
let selectedEdge = null;
let shown = 0;

function make(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function option(value, text) {
  const item = make('option', text);
  item.value = value;
  return item;
}

function recalculate() {
  const group = controls.grupo.value;
  const start = Number(controls.inicio.value);
  const end = Number(controls.fim.value);
  const minimum = Number(controls.minimo.value);
  const visible = roster.filter(person => !group || (group === 'sem-grupo'
    ? !person.grupos.length : person.grupos.includes(group)));
  const ids = new Map(visible.map(person => [person.nome, person.id]));
  const counts = new Map(visible.map(person => [person.id, 0]));
  const pairs = new Map();

  for (const row of data.anos) {
    if (row.ano < start || row.ano > end) continue;
    for (const work of row.trabalhos) {
      const members = [...new Set(work.autores.map(name => ids.get(name)).filter(id => id !== undefined))].sort((a, b) => a - b);
      for (const id of members) counts.set(id, counts.get(id) + 1);
      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          const a = members[i];
          const b = members[j];
          const key = `${a}:${b}`;
          if (!pairs.has(key)) pairs.set(key, {a, b, works: []});
          pairs.get(key).works.push({...work, ano: row.ano});
        }
      }
    }
  }

  nodes = visible.map(person => ({...person, publicacoes: counts.get(person.id)}));
  edges = [...pairs.values()].filter(pair => pair.works.length >= minimum)
    .map(pair => ({ ...pair, total: pair.works.length }));
  if (!counts.has(selected)) selected = null;
  controls.docente.replaceChildren(option('', 'Todos os docentes'), ...visible.map(p => option(p.id, p.nome)));
  el('total-docentes').textContent = number.format(nodes.length);
  el('total-pares').textContent = number.format(edges.length);
  el('total-trabalhos').textContent = number.format(new Set(edges.flatMap(pair => pair.works.map(work => work.id))).size);
  selectPerson(selected);
}

function selectPerson(id) {
  selected = id;
  controls.docente.value = id ?? '';
  drawNetwork(el('rede'), nodes, edges, selected, selectPerson);
  const person = people.get(id);
  const adjacent = person ? edges.filter(edge => edge.a === id || edge.b === id) : edges;
  const ordered = [...adjacent].sort((a, b) => b.total - a.total || a.a - b.a || a.b - b.b);
  el('titulo-docente').textContent = person?.nome ?? 'Pares com mais trabalhos';
  const groups = person?.grupos.length ? ` · ${person.grupos.join(' · ')}` : '';
  el('resumo-docente').textContent = person
    ? `${number.format(adjacent.length)} ${adjacent.length === 1 ? 'coautor' : 'coautores'} no recorte${groups}.`
    : ordered.length ? 'Selecione um docente no gráfico ou abra um dos pares abaixo.' : 'Nenhum par de coautoria no recorte selecionado.';

  const list = el('colaboradores');
  list.replaceChildren();
  for (const edge of person ? ordered : ordered.slice(0, 12)) {
    const item = make('li');
    const other = edge.a === id ? edge.b : edge.a;
    const label = person ? people.get(other).nome : `${people.get(edge.a).nome} e ${people.get(edge.b).nome}`;
    const button = make('button', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    button.onclick = () => {
      for (const control of list.querySelectorAll('button')) control.setAttribute('aria-pressed', String(control === button));
      showPair(edge);
      el('titulo-par').focus();
    };
    item.append(button, make('span', number.format(edge.total)));
    list.append(item);
  }
  showPair(null);
}

function showPair(edge) {
  selectedEdge = edge;
  shown = 0;
  el('trabalhos-par').replaceChildren();
  el('detalhe-par').hidden = !edge;
  if (!edge) return;
  const {a, b, total} = edge;
  el('resumo-par').textContent = `${people.get(a).nome} e ${people.get(b).nome} · ${number.format(total)} ${total === 1 ? 'trabalho' : 'trabalhos'}`;
  appendWorks();
}

function appendWorks() {
  const { works } = selectedEdge;
  const chunk = works.slice(shown, shown + pageSize);
  let firstTitle;
  for (const work of chunk) {
    const item = make('li');
    const title = make('h3', work.titulo);
    firstTitle ??= title;
    const metadata = make('div', `${work.ano} · ${number.format(work.citacoes)} ${work.citacoes === 1 ? 'citação' : 'citações'}`);
    metadata.className = 'work-meta';
    const doi = (work.doi ?? '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
    if (/^10\.\d{4,9}\/\S+$/i.test(doi)) {
      const link = make('a', 'DOI');
      link.href = `https://doi.org/${encodeURI(doi).replaceAll('#', '%23').replaceAll('?', '%3F')}`;
      metadata.append(link);
    } else if (/^https:\/\/openalex\.org\/W\d+$/.test(work.id)) {
      const link = make('a', 'OpenAlex');
      link.href = work.id;
      metadata.append(link);
    }
    item.append(title, metadata);
    el('trabalhos-par').append(item);
  }
  if (shown && firstTitle) {
    firstTitle.tabIndex = -1;
    firstTitle.focus();
  }
  shown += chunk.length;
  el('mais-trabalhos').hidden = shown >= works.length;
}

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

async function init() {
  [roster, data] = await Promise.all([readJson('docentes-observatorio.json'), readJson('publicacoes.json')]);
  roster.sort((a, b) => sortNames.compare(a.nome, b.nome));
  people = new Map(roster.map(person => [person.id, person]));
  const groups = [...new Set(roster.flatMap(person => person.grupos))].sort(sortNames.compare);
  controls.grupo.replaceChildren(option('', 'Todos os grupos'), ...groups.map(group => option(group, group)),
    option('sem-grupo', 'Sem grupo confirmado'));
  controls.grupo.disabled = !groups.length;
  for (const {ano} of data.anos) {
    controls.inicio.append(option(ano, ano));
    controls.fim.append(option(ano, ano));
  }
  controls.inicio.value = data.inicio;
  controls.fim.value = data.fim;
  controls.inicio.onchange = () => {
    if (Number(controls.inicio.value) > Number(controls.fim.value)) controls.fim.value = controls.inicio.value;
    recalculate();
  };
  controls.fim.onchange = () => {
    if (Number(controls.fim.value) < Number(controls.inicio.value)) controls.inicio.value = controls.fim.value;
    recalculate();
  };
  controls.docente.onchange = () => selectPerson(controls.docente.value ? Number(controls.docente.value) : null);
  controls.grupo.onchange = recalculate;
  controls.minimo.onchange = recalculate;
  el('mais-trabalhos').onclick = appendWorks;
  const covered = roster.filter(person => person.grupos.length).length;
  el('cobertura-observatorio').textContent = `A rede usa a série OpenAlex de ${data.inicio} a ${data.fim} e o cadastro de ${roster.length} docentes, dos quais ${covered} têm grupo confirmado. A cobertura de coautoria depende dos registros disponíveis na série.`;
  recalculate();
  el('estado').hidden = true;
  el('observatorio').hidden = false;
}

init().catch(error => {
  console.error(error);
  el('estado').textContent = 'Não foi possível carregar a rede. Recarregue a página para tentar novamente.';
});
