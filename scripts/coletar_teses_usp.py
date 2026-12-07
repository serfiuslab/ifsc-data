"""Colete as teses e dissertações do IFSC na Biblioteca Digital da USP."""
import argparse
import datetime
import html
import json
import re
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

SOURCE = 'https://teses.usp.br/oai'
NS = {'o': 'http://www.openarchives.org/OAI/2.0/', 'dc': 'http://purl.org/dc/elements/1.1/'}
LEVELS = {'doctoral thesis': 'doutorado', 'master thesis': 'mestrado'}
START = 1994


def collect(cache, today):
    params = {'verb': 'ListRecords', 'metadataPrefix': 'oai_dc', 'set': 'IFSC'}
    results = {}
    tokens = set()
    skipped = {}
    for page in range(1, 1000):
        target = cache / f'{page}.xml'
        if not target.exists():
            for attempt in range(3):
                try:
                    with urlopen(SOURCE + '?' + urlencode(params), timeout=45) as response:
                        content = response.read()
                    if ET.fromstring(content).find('o:error', NS) is not None:
                        raise ValueError('OAI retornou um erro')
                    target.write_bytes(content)
                    break
                except (OSError, ET.ParseError, ValueError):
                    if attempt == 2:
                        raise
                    time.sleep(2 ** attempt)
        xml = ET.parse(target)
        if xml.find('o:ListRecords', NS) is None:
            raise ValueError(f'Resposta OAI inválida na página {page}')
        for record in xml.findall('o:ListRecords/o:record', NS):
            header = record.find('o:header', NS)
            if header.get('status') == 'deleted':
                continue
            identifier = header.findtext('o:identifier', namespaces=NS)
            metadata = record.find('o:metadata/*', NS)
            if metadata is None or not identifier:
                raise ValueError('Registro OAI sem identificador ou metadados')

            def values(key):
                return list(dict.fromkeys(' '.join(html.unescape(item.text or '').split())
                                          for item in metadata.findall('dc:' + key, NS) if item.text))

            kind = next((LEVELS[v.casefold()] for v in values('type') if v.casefold() in LEVELS), None)
            if not kind:
                skipped[identifier] = values('type')
                continue
            date = next(iter(values('date')), '')
            if not re.fullmatch(r'\d{4}(?:-\d{2}-\d{2})?', date):
                raise ValueError(f'Data de defesa inválida no registro {identifier}: {date}')
            year = int(date[:4])
            if not START <= year <= today.year or len(date) == 10 and date > today.isoformat():
                continue
            links = values('identifier')
            url = next((v for v in links if re.fullmatch(r'https?://(?:www\.)?teses\.usp\.br/teses/disponiveis/76/\d+/tde-[\d-]+/?', v)), '')
            title = next(iter(values('title')), '')
            if not url or not title:
                raise ValueError(f'Falta título ou endereço oficial em {identifier}: {links}')
            results[identifier] = {
                'id': identifier.rsplit(':', 1)[-1], 'ano': year, 'data': date, 'tipo': kind,
                'titulo': title, 'autores': values('creator'), 'orientadores': values('contributor'),
                'assuntos': values('subject'), 'resumos': values('description'),
                'doi': next((v[4:] for v in links if v.startswith('doi:')), ''),
                'url': url.rstrip('/').replace('http://', 'https://', 1) + '/pt-br.html',
            }
        token = xml.findtext('o:ListRecords/o:resumptionToken', namespaces=NS)
        print(f'Página {page}: {len(results)} registros no recorte', flush=True)
        if not token:
            break
        if token in tokens:
            raise ValueError('Token OAI repetido')
        tokens.add(token)
        params = {'verb': 'ListRecords', 'resumptionToken': token}
    else:
        raise ValueError('Paginação OAI incompleta')
    if not results:
        raise ValueError('O conjunto IFSC veio vazio')
    print(f'{len(skipped)} registros de outros tipos excluídos.')
    return {'inicio': START, 'fim': today.year, 'coleta': today.isoformat(),
            'obras': sorted(results.values(), key=lambda r: (r['data'], r['id']), reverse=True)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--saida', type=Path, required=True)
    parser.add_argument('--data', type=datetime.date.fromisoformat, default=datetime.date.today())
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    data = collect(args.cache, args.data)
    abstracts = {}
    for work in data['obras']:
        bucket = work['ano'] // 5 * 5
        abstracts.setdefault(bucket, {})[work['id']] = work.pop('resumos')
    for bucket, records in abstracts.items():
        (args.saida.parent / f'teses-resumos-{bucket}.json').write_text(
            json.dumps(records, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8'
        )
    args.saida.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
