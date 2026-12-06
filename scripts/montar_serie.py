"""Reconcile the IFSC institutional collection against the faculty roster."""
import argparse
import csv
import datetime
import json
import tempfile
import unicodedata
from pathlib import Path

IFSC = 'https://openalex.org/I4405267372'
START = 1994
# Perfil com possíveis homônimos. Use somente o nome bruto para confirmar Carlos Antônio Ruggiero.
# Evidências: https://uspaberta.ime.usp.br/docentes/2005985431208159
# e https://openalex.org/W7138862415.
RUGGIERO = 'https://openalex.org/A5085828283'

def normalized(text):
    return ''.join(char for char in unicodedata.normalize('NFKD', (text or '').casefold()) if char.isalnum())

def ifsc_authorship(authorship):
    if any(institution.get('id') == IFSC for institution in authorship['institutions']):
        return True
    return any(
        'institutodefisicadesaocarlos' in normalized(label)
        or 'saocarlosinstituteofphysics' in normalized(label)
        for label in authorship.get('raw_affiliation_strings', [])
    )

def make_series(roster_path, collection, snapshot_date):
    with roster_path.open(encoding='utf-8-sig', newline='') as source:
        roster = list(csv.DictReader(source))
    orcids = {row['orcid']: row['nome'] for row in roster if row['orcid']}
    ids = {row['openalex_id'].rsplit('/', 1)[-1]: row['nome'] for row in roster if row['openalex_id']}
    names = {normalized(row['nome']): row['nome'] for row in roster}
    works = {}
    with_records = set()
    for page in sorted(collection.rglob('????-*.json')):
        for work in json.loads(page.read_text())['results']:
            matching = set()
            for authorship in work['authorships']:
                if not ifsc_authorship(authorship):
                    continue
                author = authorship['author']
                orcid = (author.get('orcid') or '').rsplit('/', 1)[-1]
                author_id = (author.get('id') or '').rsplit('/', 1)[-1]
                name = orcids.get(orcid) or ids.get(author_id)
                if not name:
                    name = names.get(normalized(authorship.get('raw_author_name')))
                if not name and author.get('id') != RUGGIERO:
                    name = names.get(normalized(author.get('display_name')))
                if name:
                    matching.add(name)
            if not matching:
                continue
            year = work['publication_year']
            if not START <= year <= snapshot_date.year:
                continue
            doi = (work.get('doi') or '').strip().lower()
            key = doi or work['id']
            with_records.update(matching)
            existing = works.get(key)
            if existing:
                matching.update(existing['autores'])
                if (existing['citacoes'], -existing['ano'], existing['id']) >= (work['cited_by_count'], -year, work['id']):
                    existing['autores'] = sorted(matching)
                    continue
            works[key] = {
                'ano': year, 'titulo': work.get('display_name') or 'Título indisponível',
                'id': work['id'], 'doi': doi or None, 'citacoes': work['cited_by_count'],
                'tipo': work['type'], 'autores': sorted(matching),
            }
    by_year = {year: [] for year in range(START, snapshot_date.year + 1)}
    for work in works.values():
        by_year[work.pop('ano')].append(work)
    years = []
    for year, entries in by_year.items():
        entries.sort(key=lambda item: (-item['citacoes'], item['titulo'].casefold(), item['id']))
        years.append({
            'ano': year, 'publicacoes': len(entries), 'citacoes': sum(item['citacoes'] for item in entries),
            'trabalhos': entries,
        })
    unmatched = sorted(row['nome'] for row in roster if row['nome'] not in with_records)
    return {
        'geradoEm': snapshot_date.isoformat(), 'inicio': START, 'fim': snapshot_date.year,
        'docentes': {
            'total': len(roster), 'consultados': len(roster), 'comPublicacoes': len(with_records),
            'semCorrespondencia': unmatched,
        },
        'total': {'publicacoes': len(works), 'citacoes': sum(row['citacoes'] for row in years)},
        'anos': years,
        'escopo': (
            f'A consulta cruzou a indexação institucional e a afiliação textual no OpenAlex com os {len(roster)} docentes informados. '
            f'Foram encontrados registros de {len(with_records)} docentes. '
            'A inclusão exige a afiliação ao IFSC na mesma autoria e correspondência por ORCID, '
            'ID OpenAlex informado ou nome completo. A deduplicação usa DOI ou ID da obra. '
            'Trabalhos com afiliação incompleta no OpenAlex podem ficar fora da série.'
        ),
    }

def save_series(data, output):
    with tempfile.NamedTemporaryFile(
        mode='w', encoding='utf-8', dir=output.parent, delete=False
    ) as temporary:
        try:
            json.dump(data, temporary, ensure_ascii=False, separators=(',', ':'))
            temporary.write('\n')
            temporary.flush()
            Path(temporary.name).replace(output)
        finally:
            Path(temporary.name).unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('roster', type=Path)
    parser.add_argument('collection', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--data-coleta', type=datetime.date.fromisoformat, default=datetime.date.today())
    args = parser.parse_args()
    data = make_series(args.roster, args.collection, args.data_coleta)
    save_series(data, args.output)
    print(data['total'], data['docentes'])
