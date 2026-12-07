"""Atualize a série anual com as obras do IFSC no OpenAlex."""
import argparse
import concurrent.futures
import datetime
import json
import math
import os
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

from montar_serie import IFSC, START, make_series, save_series

PROJECT = Path(__file__).resolve().parent.parent
INSTITUTION = IFSC.rsplit('/', 1)[-1]
FILTERS = {
    'instituicao': f'institutions.id:{INSTITUTION}',
    'afiliacao-bruta': (
        f'institutions.id:!{INSTITUTION},'
        'raw_affiliation_strings.search.exact:instituto de fisica de sao carlos'
    ),
}

def collect_page(cache, work_filter, today, year, page):
    target = cache / f'{year}-{page}.json'
    if target.exists():
        return json.loads(target.read_text())
    params = {
        'filter': f'{work_filter},publication_year:{year},to_publication_date:{today}',
        'select': 'id,doi,display_name,type,publication_year,cited_by_count,authorships,abstract_inverted_index,is_authors_truncated',
        'per_page': 100,
        'page': page,
        'sort': 'openalex_id:asc',
    }
    if key := os.environ.get('OPENALEX_API_KEY'):
        params['api_key'] = key
    query = urlencode(params)
    for attempt in range(4):
        try:
            with urlopen(f'https://api.openalex.org/works?{query}', timeout=30) as response:
                data = json.load(response)
            break
        except HTTPError as error:
            if (error.code != 429 and error.code < 500) or attempt == 3:
                raise RuntimeError(f'OpenAlex retornou HTTP {error.code} em {year}, página {page}') from None
            retry = error.headers.get('Retry-After', '')
            time.sleep(max(2 ** attempt, int(retry) if retry.isdigit() else 0))
        except URLError:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)
    target.write_text(json.dumps({'meta': {'count': data['meta']['count']}, 'results': data['results']}, ensure_ascii=False), encoding='utf-8')
    return data

def collect_year(cache, work_filter, today, year):
    for attempt in range(3):
        first = collect_page(cache, work_filter, today, year, 1)
        count = first['meta']['count']
        works = list(first['results'])
        for page in range(2, math.ceil(count / 100) + 1):
            works.extend(collect_page(cache, work_filter, today, year, page)['results'])
        if len(works) == count == len({record['id'] for record in works}):
            print(year, count, flush=True)
            return

        # OpenAlex may update its index between pages. Retry this year from scratch.
        for path in cache.glob(f'{year}-*.json'):
            path.unlink()
        if attempt < 2:
            time.sleep(2 ** attempt)
    raise ValueError(f'Paginação inconsistente em {year}: {len(works)} registros para {count} esperados.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True, help='Pasta local para retomar a coleta na mesma data.')
    parser.add_argument('--cadastro', type=Path, default=PROJECT / 'dados/docentes_ifsc_orcid_com_seniores.csv')
    parser.add_argument('--saida', type=Path, default=PROJECT / 'site/publicacoes.json')
    args = parser.parse_args()
    today = datetime.date.today()
    cache = args.cache / today.isoformat()
    cache.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        jobs = []
        for source, work_filter in FILTERS.items():
            source_cache = cache / source
            source_cache.mkdir(exist_ok=True)
            for year in range(START, today.year + 1):
                jobs.append(pool.submit(collect_year, source_cache, work_filter, today, year))
        for job in jobs:
            job.result()
    data = make_series(args.cadastro, cache, today)
    save_series(data, args.saida)
    print(data['total'])
