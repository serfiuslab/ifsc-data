"""Gere o cadastro público de docentes do Observatório a partir do CSV."""
import argparse
import csv
import json
from pathlib import Path

project = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--cadastro', type=Path, default=project / 'dados/docentes_ifsc_orcid_com_seniores.csv')
parser.add_argument('--grupos', type=Path, default=project / 'dados/grupos-docentes.json')
parser.add_argument('--saida', type=Path, default=project / 'site/docentes-observatorio.json')
args = parser.parse_args()
groups = json.loads(args.grupos.read_text(encoding='utf-8')) if args.grupos.exists() else {}
with args.cadastro.open(encoding='utf-8-sig', newline='') as source:
    teachers = [
        {'id': index, 'nome': row['nome'], 'categoria': row['categoria'], 'grupos': groups.get(row['nome'], [])}
        for index, row in enumerate(csv.DictReader(source))
    ]
if len({teacher['nome'] for teacher in teachers}) != len(teachers):
    parser.error('O CSV contém nomes duplicados.')
args.saida.write_text(json.dumps(teachers, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
