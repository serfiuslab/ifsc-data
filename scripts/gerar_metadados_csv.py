"""Prepare metadados de exportação por ano, a partir da mesma coleta do catálogo."""
import argparse
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('cache', type=Path)
parser.add_argument('--catalogo', type=Path, default=root / 'site/publicacoes.json')
parser.add_argument('--saida', type=Path, default=root / 'site/metadados-csv')
args = parser.parse_args()
catalog = json.loads(args.catalogo.read_text(encoding='utf-8'))
by_year = {row['ano']: {} for row in catalog['anos']}
years = {work['id']: row['ano'] for row in catalog['anos'] for work in row['trabalhos']}
for page in sorted(args.cache.rglob('????-*.json')):
    for work in json.loads(page.read_text(encoding='utf-8'))['results']:
        identifier = work['id']
        if identifier not in years:
            continue
        entries = by_year[years[identifier]]
        authors = [
            author['author'].get('display_name') or author.get('raw_author_name') or ''
            for author in work['authorships']
        ]
        abstract = work.get('abstract_inverted_index')
        previous = entries.get(identifier)
        if previous:
            authors = max(previous['autoria'], authors, key=len)
            abstract = abstract or previous['resumo']
        entries[identifier] = {
            'autoria': authors,
            'resumo': abstract,
            'truncada': bool(work.get('is_authors_truncated')),
        }
if sum(map(len, by_year.values())) != len(years):
    parser.error('O cache da coleta não contém todos os registros do catálogo.')
args.saida.mkdir(parents=True, exist_ok=True)
for year, entries in by_year.items():
    (args.saida / f'{year}.json').write_text(
        json.dumps(entries, ensure_ascii=False, separators=(',', ':')), encoding='utf-8'
    )
print(f'{len(years)} obras preparadas para exportação.')
