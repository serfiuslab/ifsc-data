const el = (id) => document.getElementById(`tese-${id}`);
const number = new Intl.NumberFormat('pt-BR');
const labels = {mestrado: 'Dissertação de mestrado', doutorado: 'Tese de doutorado'};
const start = el('inicio');
const end = el('fim');
const search = el('busca');
const type = el('tipo');
const pageSize = 20;
const years = new Map();
const abstracts = new Map();
let data;
let filtered = [];
let shown = 0;
let exporting = false;

function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

const normalize = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

async function getAbstracts(work) {
  const bucket = Math.floor(work.ano / 5) * 5;
  if (!abstracts.has(bucket)) {
    abstracts.set(bucket, readJson(`teses-resumos-${bucket}.json`).catch(error => {
      abstracts.delete(bucket);
      throw error;
    }));
  }
  const entries = await abstracts.get(bucket);
  if (!Array.isArray(entries[work.id])) throw new Error(`Resumo sem registro para ${work.id}`);
  return entries[work.id];
}

function renderResults() {
  const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
  const first = Number(start.value);
  const last = Number(end.value);
  filtered = data.obras.filter(work => work.ano >= first && work.ano <= last &&
    (!type.value || type.value === work.tipo) && terms.every(term => work.searchable.includes(term)));
  for (const [year, button] of years) {
    button.setAttribute('aria-pressed', String(year >= first && year <= last));
  }
  el('feedback').textContent = filtered.length
    ? `${number.format(filtered.length)} ${filtered.length === 1 ? 'trabalho encontrado' : 'trabalhos encontrados'}.`
    : 'Nenhum trabalho encontrado com esses filtros.';
  el('exportar').disabled = exporting || !filtered.length;
  el('lista').replaceChildren();
  shown = 0;
  appendResults();
}

function appendResults() {
  const batch = filtered.slice(shown, shown + pageSize);
  const list = el('lista');
  let firstTitle;
  for (const work of batch) {
    const item = node('li');
    const title = node('h3');
    firstTitle ??= title;
    const link = node('a', work.titulo);
    link.href = work.url;
    title.append(link);
    item.append(title, node('p', `${work.ano} · ${labels[work.tipo]}`),
      node('p', `Autoria: ${work.autores.join(' · ')}`),
      node('p', `Orientação: ${work.orientadores.join(' · ')}`));
    if (work.assuntos.length) item.append(node('p', `Assuntos: ${work.assuntos.join(' · ')}`));
    const details = node('details');
    details.className = 'tese-resumo';
    const content = node('div');
    details.append(node('summary', 'Ver resumos'), content);
    details.addEventListener('toggle', async () => {
      if (!details.open || content.dataset.loaded) return;
      try {
        content.textContent = 'Carregando…';
        const entries = await getAbstracts(work);
        content.replaceChildren(...entries.map(text => node('p', text)));
        if (!entries.length) content.textContent = 'Resumo indisponível.';
        content.dataset.loaded = 'true';
      } catch {
        content.textContent = 'Não foi possível carregar os resumos. Feche e abra para tentar novamente.';
      }
    });
    item.append(details);
    list.append(item);
  }
  if (shown && firstTitle) {
    firstTitle.tabIndex = -1;
    firstTitle.focus();
  }
  shown += batch.length;
  el('mais').hidden = shown >= filtered.length;
}

function buildChart() {
  const counts = new Map();
  for (let year = data.inicio; year <= data.fim; year++) counts.set(year, {mestrado: 0, doutorado: 0});
  for (const work of data.obras) counts.get(work.ano)[work.tipo]++;
  const max = Math.max(1, ...[...counts.values()].flatMap(count => Object.values(count)));
  for (const [year, count] of counts) {
    for (const select of [start, end]) {
      const option = node('option', year);
      option.value = year;
      select.append(option);
    }
    const button = node('button');
    button.type = 'button';
    button.title = `${year} · ${count.mestrado} dissertações e ${count.doutorado} teses`;
    button.setAttribute('aria-label', button.title);
    button.onclick = () => {
      start.value = end.value = year;
      renderResults();
    };
    const bars = node('span');
    bars.className = 'tese-barras';
    bars.setAttribute('aria-hidden', 'true');
    for (const value of [count.mestrado, count.doutorado]) {
      const bar = node('span');
      bar.className = 'tese-barra';
      bar.style.height = `${value / max * 100}%`;
      bars.append(bar);
    }
    button.append(bars, node('span', year));
    years.set(year, button);
    el('grafico').append(button);
    const row = node('tr');
    const header = node('th', year);
    header.scope = 'row';
    row.append(header, node('td', count.mestrado), node('td', count.doutorado));
    el('tabela').append(row);
  }
}

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[\s\x00-\x1f]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function exportCsv() {
  const records = filtered;
  const period = `${start.value}-${end.value}`;
  exporting = true;
  el('exportar').disabled = true;
  el('feedback').textContent = 'Preparando CSV…';
  try {
    const summaries = await Promise.all(records.map(getAbstracts));
    const rows = [['ano_defesa', 'data_defesa', 'tipo', 'titulo', 'autores', 'orientadores', 'assuntos', 'resumos_publicos', 'doi', 'url_usp']];
    records.forEach((work, index) => rows.push([
      work.ano, work.data, labels[work.tipo], work.titulo, work.autores.join(' | '),
      work.orientadores.join(' | '), work.assuntos.join(' | '), summaries[index].join('\n\n'), work.doi, work.url,
    ]));
    const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    const link = node('a');
    link.href = url;
    link.download = `ifsc-teses-dissertacoes-${period}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    el('feedback').textContent = `${number.format(records.length)} trabalhos exportados.`;
  } catch (error) {
    console.error(error);
    el('feedback').textContent = 'Não foi possível preparar o CSV. Tente novamente.';
  } finally {
    exporting = false;
    el('exportar').disabled = !filtered.length;
  }
}

function clearFilters() {
  start.value = data.inicio;
  end.value = data.fim;
  search.value = type.value = '';
  renderResults();
}

async function init() {
  data = await readJson('teses-dados.json');
  for (const work of data.obras) {
    work.searchable = normalize([work.titulo, ...work.autores, ...work.orientadores, ...work.assuntos].join(' '));
  }
  buildChart();
  start.onchange = () => {
    if (Number(start.value) > Number(end.value)) end.value = start.value;
    renderResults();
  };
  end.onchange = () => {
    if (Number(end.value) < Number(start.value)) start.value = end.value;
    renderResults();
  };
  search.oninput = type.onchange = renderResults;
  el('limpar').onclick = clearFilters;
  el('mais').onclick = appendResults;
  el('exportar').onclick = exportCsv;
  clearFilters();
  const date = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'long', timeZone: 'UTC'}).format(new Date(data.coleta));
  el('coleta').textContent = `Coleta em ${date} · ${number.format(data.obras.length)} registros.`;
  el('status').hidden = true;
  for (const section of ['controles', 'serie', 'resultados']) el(section).hidden = false;
}

init().catch(error => {
  console.error(error);
  el('status').textContent = 'Não foi possível carregar o catálogo. Recarregue a página para tentar novamente.';
});
