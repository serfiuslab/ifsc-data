const element = (id) => document.getElementById(id);
const formatNumber = new Intl.NumberFormat('pt-BR');
const formatDate = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'long', timeZone: 'UTC'});
const pageSize = 20;

const yearSelect = element('ano');
const chart = element('grafico');
const workList = element('obras');
const search = element('busca-publicacoes');
const more = element('mais');
const replay = element('reproduzir');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const liveRegions = [element('destaques'), element('leitura-grafico'), element('status-lista')];
const metricSwitches = [...document.querySelectorAll('[data-metrica]')];
const modeSwitches = [...document.querySelectorAll('[data-modo]')];
const charts = new Map();
let byYear;
let selectedYear;
let shownWorks = 0;
let matchingWorks = [];
let metric = 'publicacoes';
let cumulative = false;
let playback = null;

function node(tag, text) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
}

function safeLink(work) {
  const doi = work.doi?.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  if (doi && /^10\.\d{4,9}\/\S+$/i.test(doi)) {
    return {url: `https://doi.org/${encodeURI(doi).replaceAll('#', '%23').replaceAll('?', '%3F')}`, text: `DOI ${doi}`};
  }
  if (/^https:\/\/openalex\.org\/W\d+$/.test(work.id)) return {url: work.id, text: 'Registro no OpenAlex'};
  return null;
}

function workItem(work) {
  const item = node('li');
  item.append(node('h3', work.titulo || 'Título indisponível'));
  if (work.autores?.length) item.append(node('p', `Docentes identificados: ${work.autores.join(', ')}`));
  const metadata = node('div');
  metadata.className = 'work-meta';
  metadata.append(node('span', `${formatNumber.format(work.citacoes)} ${work.citacoes === 1 ? 'citação' : 'citações'}`));
  const target = safeLink(work);
  if (target) {
    const link = node('a', target.text);
    link.href = target.url;
    metadata.append(link);
  }
  item.append(metadata);
  return item;
}

function normalizeSearch(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

function filterWorks() {
  const words = normalizeSearch(search.value ?? '').trim().split(/\s+/).filter(Boolean);
  const works = byYear.get(selectedYear).trabalhos;
  matchingWorks = words.length ? works.filter(work => {
    const searchable = normalizeSearch([work.titulo, work.doi, ...(work.autores ?? [])].join(' '));
    return words.every(word => searchable.includes(word));
  }) : works;
  workList.replaceChildren();
  shownWorks = 0;
  loadWorks();
}

search.addEventListener('input', () => {
  if (selectedYear !== undefined) filterWorks();
});

function loadWorks() {
  const works = matchingWorks;
  const next = works.slice(shownWorks, shownWorks + pageSize);
  const entries = next.map(workItem);
  workList.append(...entries);
  if (shownWorks > 0 && entries.length) {
    const firstNewTitle = entries[0].querySelector('h3');
    firstNewTitle.tabIndex = -1;
    firstNewTitle.focus();
  }
  shownWorks += next.length;
  more.hidden = shownWorks >= works.length;
  element('status-lista').textContent = works.length
    ? `${formatNumber.format(shownWorks)} de ${formatNumber.format(works.length)} registros exibidos.`
    : search.value?.trim()
      ? 'Nenhuma publicação corresponde à busca neste ano.'
      : 'Nenhum registro disponível para este ano.';
}

function selectYear(year, follow = false) {
  const data = byYear.get(year);
  if (!data) return;
  selectedYear = year;
  yearSelect.value = String(year);
  for (const [value, button] of charts) {
    button.setAttribute('aria-pressed', String(value === year));
    button.setAttribute('data-futuro', String(playback !== null && value > year));
  }
  if (follow) followYear(year);
  showChartReading();
  element('ano-destaque').textContent = year;
  element('publicacoes-destaque').textContent = formatNumber.format(data.publicacoes);
  element('citacoes-destaque').textContent = formatNumber.format(data.citacoes);
  element('ano-lista').textContent = year;
  filterWorks();
}

function followYear(year) {
  const scroll = element('rolagem');
  const bar = charts.get(year);
  scroll.scrollLeft += bar.getBoundingClientRect().left - scroll.getBoundingClientRect().left - (scroll.clientWidth - bar.clientWidth) / 2;
}

function showChartReading() {
  const current = charts.get(selectedYear);
  if (current) element('leitura-grafico').textContent = current.title;
}

function drawChart() {
  let total = 0;
  const values = [...byYear.values()].map((entry) => {
    total += entry[metric];
    return cumulative ? total : entry[metric];
  });
  const max = Math.max(1, ...values);
  const unit = metric === 'publicacoes' ? 'publicações' : 'citações';
  [...charts.entries()].forEach(([year, button], index) => {
    const label = `${year} · ${formatNumber.format(values[index])} ${unit}${cumulative ? ' no acumulado' : ''}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.style.setProperty('--height', `${100 * values[index] / max}%`);
  });
  showChartReading();
}

function buildViews(data) {
  if (!Array.isArray(data.anos) || !data.anos.length || data.anos.some((row) =>
    !Number.isInteger(row.ano) || !Number.isInteger(row.publicacoes) || !Number.isInteger(row.citacoes) || !Array.isArray(row.trabalhos)
  )) throw new Error('Série anual inválida');
  byYear = new Map(data.anos.map((entry) => [entry.ano, entry]).sort(([a], [b]) => a - b));
  for (const [year, row] of byYear) {
    const option = node('option', year);
    option.value = year;
    yearSelect.append(option);

    const tr = node('tr');
    const th = node('th', year);
    th.scope = 'row';
    tr.append(th, node('td', formatNumber.format(row.publicacoes)), node('td', formatNumber.format(row.citacoes)));
    element('linhas').append(tr);

    const button = node('button');
    button.type = 'button';
    const slot = node('span');
    slot.className = 'bar-slot';
    const bar = node('span');
    bar.className = 'bar';
    slot.append(bar);
    const label = node('span', year);
    label.className = 'chart-year';
    button.append(slot, label);
    button.onclick = () => {
      stopPlayback();
      selectYear(year);
    };
    charts.set(year, button);
    chart.append(button);
  }
  const consulted = data.docentes.consultados;
  const total = data.docentes.total;
  element('cobertura').textContent = `${data.inicio}–${data.fim} · ${formatNumber.format(consulted)} de ${formatNumber.format(total)} docentes consultados · OpenAlex`;
  if (data.total) {
    element('cobertura').append(` · ${formatNumber.format(data.total.publicacoes)} publicações e ${formatNumber.format(data.total.citacoes)} citações no período`);
  }
  const timestamp = new Date(data.geradoEm);
  const update = Number.isFinite(timestamp.valueOf()) ? ` Dados coletados em ${formatDate.format(timestamp)}.` : '';
  const scope = typeof data.escopo === 'string' ? data.escopo : '';
  if (scope) element('metodologia').append(` ${scope}`);
  if (timestamp.getUTCFullYear() === data.fim) {
    element('metodologia').append(` O ano de ${data.fim} reflete os registros disponíveis até a coleta.`);
  }
  element('metodologia').append(update);
  drawChart();
  selectYear([...byYear.values()].reverse().find((value) => value.publicacoes > 0)?.ano ?? byYear.keys().next().value);
  element('serie').hidden = false;
  element('detalhe').hidden = false;
  element('carregamento').hidden = true;
  setupCsv(data.anos);
  followYear(selectedYear);
}

for (const button of metricSwitches) {
  button.onclick = () => {
    metric = button.dataset.metrica;
    for (const option of metricSwitches) option.setAttribute('aria-pressed', String(option === button));
    drawChart();
  };
}
for (const button of modeSwitches) {
  button.onclick = () => {
    cumulative = button.dataset.modo === 'acumulado';
    for (const option of modeSwitches) option.setAttribute('aria-pressed', String(option === button));
    drawChart();
  };
}

function stopPlayback() {
  if (playback === null) return;
  clearInterval(playback);
  playback = null;
  replay.textContent = 'Reproduzir evolução';
  for (const button of charts.values()) button.setAttribute('data-futuro', 'false');
  for (const region of liveRegions) region.setAttribute('aria-live', 'polite');
}

function updateMotionPreference() {
  if (motionPreference.matches) stopPlayback();
  replay.hidden = motionPreference.matches;
}

replay.onclick = () => {
  if (playback !== null) {
    stopPlayback();
    return;
  }
  if (motionPreference.matches) return;
  const years = [...byYear.keys()];
  let index = 0;
  replay.textContent = 'Parar reprodução';
  for (const region of liveRegions) region.setAttribute('aria-live', 'off');
  playback = setInterval(() => {
    index += 1;
    selectYear(years[index], true);
    if (index === years.length - 1) stopPlayback();
  }, 400);
  selectYear(years[0], true);
  if (years.length === 1) stopPlayback();
};
motionPreference.addEventListener('change', updateMotionPreference);
updateMotionPreference();

yearSelect.onchange = () => {
  stopPlayback();
  selectYear(Number(yearSelect.value), true);
};
more.onclick = loadWorks;
async function loadData() {
  if (globalThis.location?.protocol === 'file:') {
    element('carregamento').textContent = 'Abra a página por um servidor HTTP local para carregar a série bibliográfica. Consulte o README do projeto.';
    return;
  }
  try {
    const response = await fetch('publicacoes.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    buildViews(await response.json());
  } catch (error) {
    console.error(error);
    element('carregamento').textContent = 'A série bibliográfica está indisponível no momento.';
  }
}
loadData();

function setupCsv(years) {
  const start = element('csv-inicio');
  const end = element('csv-fim');
  for (const {ano} of years) {
    for (const select of [start, end]) {
      const option = node('option', ano);
      option.value = ano;
      select.append(option);
    }
  }
  start.value = end.value = selectedYear;
  start.onchange = () => {
    if (Number(start.value) > Number(end.value)) end.value = start.value;
  };
  end.onchange = () => {
    if (Number(end.value) < Number(start.value)) start.value = end.value;
  };
  element('csv-exportar').onclick = () => exportPublicationsCsv(Number(start.value), Number(end.value));
  element('exportacao-publicacoes').hidden = false;
}

function abstractText(index) {
  const words = [];
  for (const [word, positions] of Object.entries(index ?? {})) {
    for (const position of positions) words[position] = word;
  }
  return words.join(' ');
}

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[\s\x00-\x1f]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function exportPublicationsCsv(start, end) {
  const button = element('csv-exportar');
  const status = element('csv-status');
  const years = [...byYear.values()].filter(row => row.ano >= start && row.ano <= end && row.trabalhos.length);
  if (!years.length) {
    status.textContent = 'Nenhuma publicação no intervalo selecionado.';
    return;
  }
  button.disabled = true;
  status.textContent = 'Preparando o arquivo CSV…';
  try {
    const rows = [['ano', 'titulo', 'primeiro_autor', 'coautores', 'docentes_ifsc', 'doi', 'resumo', 'citacoes', 'tipo', 'openalex', 'autoria_truncada']];
    for (const {ano, trabalhos} of years) {
      const response = await fetch(`metadados-csv/${ano}.json`);
      if (!response.ok) throw new Error(`Metadados de ${ano}: HTTP ${response.status}`);
      const metadata = await response.json();
      for (const work of trabalhos) {
        const {autoria, resumo, truncada} = metadata[work.id];
        rows.push([ano, work.titulo, autoria[0], autoria.slice(1).filter(Boolean).join(' | '),
          work.autores.join(' | '), work.doi, abstractText(resumo), work.citacoes, work.tipo, work.id, truncada ? 'sim' : 'não']);
      }
    }
    const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    const link = node('a');
    link.href = url;
    link.download = start === end ? `ifsc-publicacoes-${start}.csv` : `ifsc-publicacoes-${start}-${end}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `${formatNumber.format(rows.length - 1)} publicações exportadas.`;
  } catch (error) {
    console.error(error);
    status.textContent = 'Não foi possível carregar os metadados do intervalo. Tente novamente.';
  } finally {
    button.disabled = false;
  }
}
