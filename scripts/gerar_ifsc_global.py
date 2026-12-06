"""Monte a série de coautoria internacional usando o catálogo e o cache OpenAlex."""

import argparse
import json
import re
import tempfile
from pathlib import Path

from montar_serie import ifsc_authorship, normalized

PROJECT = Path(__file__).resolve().parent.parent
COUNTRY_CODE = re.compile(r'^[A-Z]{2}$')


def author_keys(authorship):
    author = authorship.get('author') or {}
    keys = {('id', author['id'])} if author.get('id') else set()
    for value in (author.get('orcid'), authorship.get('raw_orcid')):
        if value:
            keys.add(('orcid', value.rstrip('/').rsplit('/', 1)[-1].upper()))
    for value in (author.get('display_name'), authorship.get('raw_author_name')):
        if name := normalized(value):
            keys.add(('name', name))
    return keys


def international_countries(authorships):
    ifsc_authors = [author for author in authorships if ifsc_authorship(author)]
    if not ifsc_authors:
        return None
    local_keys = {key for author in ifsc_authors for key in author_keys(author)}
    codes = set()
    for author in authorships:
        if ifsc_authorship(author) or local_keys.intersection(author_keys(author)):
            continue
        codes.update(author.get('countries') or [])
        codes.update(
            institution.get('country_code')
            for institution in (author.get('institutions') or [])
        )
    return {
        code for code in codes
        if isinstance(code, str) and code != 'BR' and COUNTRY_CODE.fullmatch(code)
    }


def make_global(snapshot, collection):
    catalog = {
        work['id']: {
            'id': work['id'], 'ano': year['ano'],
            'titulo': work['titulo'], 'doi': work['doi'],
        }
        for year in snapshot['anos'] for work in year['trabalhos']
    }
    if len(catalog) != snapshot['total']['publicacoes']:
        raise ValueError('A quantidade de identificadores únicos difere do total do catálogo.')

    found = set()
    with_ifsc_authorship = set()
    country_codes = {}
    for page in sorted(collection.rglob('????-*.json')):
        for work in json.loads(page.read_text(encoding='utf-8'))['results']:
            work_id = work['id']
            if work_id not in catalog:
                continue
            found.add(work_id)
            countries = international_countries(work['authorships'])
            if countries is None:
                continue
            with_ifsc_authorship.add(work_id)
            if countries:
                country_codes.setdefault(work_id, set()).update(countries)
    missing = catalog.keys() - found
    if missing:
        raise ValueError(
            f'Cache incompleto: {len(missing)} obras do catálogo não foram recuperadas. '
            'Use o cache da mesma coleta do catálogo anual.'
        )
    if unmatched := found - with_ifsc_authorship:
        raise ValueError(f'O cache não confirma a autoria do IFSC em {len(unmatched)} obras.')

    works = [
        {**catalog[work_id], 'paises': sorted(countries)}
        for work_id, countries in country_codes.items()
    ]
    works.sort(key=lambda work: (work['ano'], work['titulo'].casefold(), work['id']))
    return {
        'inicio': snapshot['inicio'],
        'fim': snapshot['fim'],
        'geradoEm': snapshot['geradoEm'],
        'cobertura': {
            'obrasCatalogo': len(catalog),
            'obrasLocalizadas': len(found),
            'obrasInternacionais': len(works),
            'paises': len({country for work in works for country in work['paises']}),
        },
        'obras': works,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path, help='Pasta da data da coleta no cache OpenAlex.')
    parser.add_argument('--catalogo', type=Path, default=PROJECT / 'site/publicacoes.json')
    parser.add_argument('--saida', type=Path, default=PROJECT / 'site/global-dados.json')
    args = parser.parse_args()

    snapshot = json.loads(args.catalogo.read_text(encoding='utf-8'))
    data = make_global(snapshot, args.cache)
    with tempfile.NamedTemporaryFile(
        mode='w', encoding='utf-8', dir=args.saida.parent, delete=False
    ) as temporary:
        path = Path(temporary.name)
        try:
            json.dump(data, temporary, ensure_ascii=False, separators=(',', ':'))
            temporary.write('\n')
            temporary.close()
            path.chmod(0o644)
            path.replace(args.saida)
        finally:
            path.unlink(missing_ok=True)
    print(json.dumps(data['cobertura'], ensure_ascii=False))


if __name__ == '__main__':
    main()
