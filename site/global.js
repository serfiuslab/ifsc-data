import { mountMap } from './global-mapa.js';

const get = (id) => document.getElementById(`global-${id}`);
const format = new Intl.NumberFormat('pt-BR');
const regions = new Intl.DisplayNames(['pt-BR'], {type: 'region'});
const collator = new Intl.Collator('pt-BR');
const pageSize = 20;
const start = get('inicio');
const end = get('fim');
const countrySelect = get('pais');
const download = get('exportar');
const ranking = get('ranking');
let data;
let updateMap;
let periodWorks = [];
let displayedWorks = [];
let counts = new Map();
let selected = '';
let shown = 0;

const countryName = (code) => regions.of(code) ?? code;

function make(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function option(value, text = value) {
  const element = make('option', text);
  element.value = value;
  return element;
}

function setPeriod() {
  const first = Number(start.value);
  const last = Number(end.value);
  periodWorks = data.obras.filter(work => work.ano >= first && work.ano <= last);
  counts = new Map();
  for (const work of periodWorks) {
    for (const country of work.paises) counts.set(country, (counts.get(country) ?? 0) + 1);
  }
  const ordered = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || collator.compare(countryName(a), countryName(b)));
  const alphabetical = [...counts.keys()].sort((a, b) => collator.compare(countryName(a), countryName(b)));
  countrySelect.replaceChildren(option('', 'Todos os países'), ...alphabetical.map(code => option(code, countryName(code))));
  countrySelect.disabled = !counts.size;
  ranking.replaceChildren(...ordered.map(code => {
    const item = make('li');
    const button = make('button');
    button.type = 'button';
    button.dataset.pais = code;
    button.append(make('span', countryName(code)), make('span', format.format(counts.get(code))));
    button.onclick = () => selectCountry(selected === code ? '' : code);
    item.append(button);
    return item;
  }));
  get('lista-vazia').hidden = counts.size > 0;
  get('periodo').disabled = first === data.inicio && last === data.fim;
  get('anos').textContent = first === last ? first : `${first}–${last}`;
  get('total').textContent = format.format(periodWorks.length);
  get('paises').textContent = format.format(counts.size);
  get('legenda').hidden = !counts.size;
  const max = counts.get(ordered[0]) ?? 0;
  get('legenda').setAttribute('data-escala', max === 1 ? 'unica' : 'gradiente');
  get('maximo').textContent = max ? format.format(max) : '';
  selectCountry(counts.has(selected) ? selected : '');
}

function selectCountry(code) {
  selected = counts.has(code) ? code : '';
  countrySelect.value = selected;
  for (const button of ranking.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.pais === selected));
  }
  updateMap?.(counts, selected || null);
  displayedWorks = selected ? periodWorks.filter(work => work.paises.includes(selected)) : periodWorks;
  const scope = selected ? countryName(selected) : 'Todos os países';
  get('resultados-resumo').textContent = `${scope} · ${get('anos').textContent} · ${format.format(displayedWorks.length)} ${displayedWorks.length === 1 ? 'trabalho' : 'trabalhos'}`;
  download.disabled = !displayedWorks.length;
  get('obras').replaceChildren();
  shown = 0;
  appendWorks();
}

function appendWorks() {
  const rows = displayedWorks.slice(shown, shown + pageSize);
  let firstTitle;
  for (const work of rows) {
    const item = make('li');
    const title = make('h3', work.titulo);
    firstTitle ??= title;
    const metadata = make('div', `${work.ano} · ${work.paises.map(countryName).join(', ')}`);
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
    get('obras').append(item);
  }
  if (shown && firstTitle) {
    firstTitle.tabIndex = -1;
    firstTitle.focus();
  }
  shown += rows.length;
  get('mais').hidden = shown >= displayedWorks.length;
}

export function csvRows(works, country, aggregate) {
  const rows = [];
  const totals = new Map();
  for (const work of works) {
    for (const code of work.paises) {
      if (country && country !== code) continue;
      if (aggregate) {
        const key = `${work.ano}-${code}`;
        if (!totals.has(key)) totals.set(key, [work.ano, code, countryName(code), 0]);
        totals.get(key)[3]++;
      } else rows.push([work.ano, code, countryName(code), work.titulo, work.doi ?? '', work.id]);
    }
  }
  const header = aggregate
    ? ['ano', 'pais_iso2', 'pais', 'publicacoes']
    : ['ano', 'pais_iso2', 'pais', 'titulo', 'doi', 'openalex'];
  if (aggregate) rows.push(...totals.values());
  rows.sort((a, b) => a[0] - b[0] || collator.compare(a[2], b[2]) || collator.compare(String(a[3]), String(b[3])));
  return [header, ...rows];
}

export function serializeCsv(rows) {
  return '\uFEFF' + rows.map(row => row.map(value => {
    const text = String(value);
    const safe = /^[\s\x00-\x1f]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n') + '\r\n';
}

function exportCsv() {
  const aggregate = get('formato').value === 'anual';
  const blob = new Blob([serializeCsv(csvRows(displayedWorks, selected, aggregate))], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = make('a');
  link.href = url;
  link.download = `ifsc-global-${aggregate ? 'totais' : 'publicacoes'}-${start.value}-${end.value}${selected ? '-' + selected : ''}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function init() {
  const response = await fetch('global-dados.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  data = await response.json();
  data.obras.sort((a, b) => b.ano - a.ano || collator.compare(a.titulo, b.titulo));
  for (let year = data.inicio; year <= data.fim; year++) {
    start.append(option(year));
    end.append(option(year));
  }
  start.value = data.inicio;
  end.value = data.fim;
  start.onchange = () => {
    if (Number(start.value) > Number(end.value)) end.value = start.value;
    setPeriod();
  };
  end.onchange = () => {
    if (Number(end.value) < Number(start.value)) start.value = end.value;
    setPeriod();
  };
  countrySelect.onchange = () => selectCountry(countrySelect.value);
  get('periodo').onclick = () => {
    start.value = data.inicio;
    end.value = data.fim;
    setPeriod();
  };
  get('mais').onclick = appendWorks;
  download.onclick = exportCsv;
  setPeriod();
  get('painel').hidden = false;
  get('status').hidden = true;

  try {
    updateMap = await mountMap(get('mapa'), code => selectCountry(code === selected ? '' : code));
    updateMap(counts, selected || null);
  } catch (error) {
    console.error(error);
    const status = get('mapa-status');
    status.textContent = 'O mapa está indisponível. Consulte os trabalhos pela lista de países.';
    status.hidden = false;
  }
}

init().catch(error => {
  console.error(error);
  get('status').textContent = 'Não foi possível carregar as colaborações. Recarregue a página para tentar novamente.';
});
