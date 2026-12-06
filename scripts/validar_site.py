"""Confira a consistência das três páginas antes de publicar."""
import json
from pathlib import Path

site = Path(__file__).resolve().parent.parent / 'site'


def read(filename):
    return json.loads((site / filename).read_text(encoding='utf-8'))


catalog = read('publicacoes.json')
global_data = read('global-dados.json')
roster = read('docentes-observatorio.json')
teachers = {row['nome'] for row in roster}
assert teachers and len(teachers) == len(roster) == catalog['docentes']['total']
assert (global_data['inicio'], global_data['fim'], global_data['geradoEm']) == (
    catalog['inicio'], catalog['fim'], catalog['geradoEm']
)
assert [row['ano'] for row in catalog['anos']] == list(range(catalog['inicio'], catalog['fim'] + 1))
years = {}
for row in catalog['anos']:
    works = row['trabalhos']
    assert row['publicacoes'] == len(works)
    assert row['citacoes'] == sum(work['citacoes'] for work in works)
    for work in works:
        assert work['id'] not in years and set(work['autores']) <= teachers
        years[work['id']] = row['ano']
assert len(years) == catalog['total']['publicacoes'] > 0
assert sum(row['citacoes'] for row in catalog['anos']) == catalog['total']['citacoes']
international = global_data['obras']
assert len(international) == len({work['id'] for work in international}) > 0
for work in international:
    assert years[work['id']] == work['ano']
    countries = work['paises']
    assert countries and len(set(countries)) == len(countries) and 'BR' not in countries
for file in (
    'index.html', 'observatorio.html', 'ifsc-global.html', 'assets/ifsc.jpg', 'assets/usp.png',
    'estilos.css', 'publicacoes.js', 'observatorio.css', 'observatorio.js',
    'observatorio-rede.js', 'global.css', 'global.js', 'global-mapa.js', 'global-mapa.json',
):
    assert (site / file).stat().st_size > 0, file
print(f'{len(years)} publicações, {len(international)} publicações internacionais e {len(teachers)} docentes.')
