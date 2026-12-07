# Publicações dos docentes do IFSC

Projeto local na eris, em `/home/fdlima/Documents/IFSC`. A etapa 1 acompanha a produção científica por ano de publicação, a partir de 1994, ano de criação do Instituto de Física de São Carlos como unidade autônoma da USP.

## Abrir a página

Na eris, sirva a pasta da página e abra [http://127.0.0.1:8765/](http://127.0.0.1:8765/) no navegador.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory /home/fdlima/Documents/IFSC/site
```

O gráfico alterna entre publicações e citações, com visualizações anual e acumulada. Selecione um ano no gráfico ou no menu para consultar os trabalhos, seus DOI e suas citações. A tabela apresenta os mesmos totais por ano.

## Fontes

- Cadastro original dos 103 docentes, dos quais 20 são seniores, em `dados/docentes_ifsc_orcid_com_seniores.csv`.
- Ano inicial confirmado no [histórico oficial do IFSC](https://www2.ifsc.usp.br/portal-ifsc/historico-memorias-ifsc/).
- Referência funcional da série histórica no [código do INEO](https://github.com/SerfiusLab/ineo-website/tree/1d159a5b56104db157222cfe4128723339871155).
- Referência visual na paleta do [portal do IFSC](https://www2.ifsc.usp.br/portal-ifsc/).

A página agrupa as obras pelo ano de publicação. As citações são o total acumulado recebido pelas obras de cada ano na data de coleta. A interface apresenta a cobertura do levantamento e os critérios de inclusão. O Observatório Científico integra a etapa 2. O IFSC Global integra a etapa 3 e apresenta as colaborações internacionais.

## Atualizar o levantamento

```bash
cd /home/fdlima/Documents/IFSC
python3 scripts/sincronizar_openalex.py --cache /tmp/ifsc-openalex
```

O importador consulta por ano o [registro institucional do IFSC no OpenAlex](https://openalex.org/I4405267372) e obras fora desse registro com o nome do instituto no texto de afiliação. Use a variável de ambiente `OPENALEX_API_KEY` se o limite compartilhado de acesso anônimo estiver esgotado. O cache é separado por dia e permite retomar a coleta. O JSON da página é substituído após a validação da paginação.

A seleção exige que a mesma autoria tenha vínculo com o IFSC e corresponda ao cadastro por ORCID, ID OpenAlex ou nome completo normalizado. O levantamento inclui os tipos de publicação retornados pela fonte e deduplica por DOI ou, quando ausente, ID OpenAlex. O período começa no ano civil de 1994. A coleção reflete a cobertura da fonte e pode omitir afiliações incompletas ou autorias truncadas na API.

Na coleta de 6 de dezembro de 2026, foram encontradas obras para 99 dos 103 docentes do cadastro. Quatro não tiveram obras que satisfizessem os critérios nessa coleta. Os nomes constam em `docentes.semCorrespondencia` no arquivo `site/publicacoes.json`.

## Observatório Científico

Abra [Observatório Científico](http://127.0.0.1:8765/observatorio.html) pela prévia local. A rede cruza as coautorias da série anual com os 103 nomes do cadastro. Cada linha representa um par de docentes. Selecione um par na lista ao lado da rede para abrir seus trabalhos. Os totais de trabalhos contam cada obra uma vez, mesmo quando ela aparece em múltiplos pares.

A interface usa o [Observatório do INEO](https://github.com/SerfiusLab/ineo-website/blob/1d159a5b56104db157222cfe4128723339871155/observatorio.html) como referência de interação e compartilha a série já servida pela página de publicações. O cadastro público da rede omite colunas do CSV que a página dispensa.

Os grupos são vínculos declarados nas listas oficiais de [docentes](https://www2.ifsc.usp.br/portal-ifsc/lista-de-docentes/) e [seniores](https://www2.ifsc.usp.br/portal-ifsc/lista-de-docentes-seniores/). O filtro usa esse retrato institucional para todos os anos e só mantém pares com os dois membros no grupo selecionado. Para regenerar o cadastro após atualizar o CSV ou o mapeamento `dados/grupos-docentes.json`, execute na raiz do projeto:

```bash
python3 scripts/gerar_docentes_observatorio.py
```

## IFSC Global

Abra [IFSC Global](http://127.0.0.1:8765/ifsc-global.html) pela prévia local. A página inicia na série completa. Os seletores de ano aceitam uma faixa inclusiva ou um único ano. O gradiente muda com o maior número de trabalhos por país no recorte. Selecione um país no mapa ou na lista para consultar suas publicações.

O botão **Exportar CSV** aplica o recorte de anos e o país selecionado, se houver. O formato **Publicações por país** tem uma linha por obra e país parceiro. O formato **Totais por ano e país** agrupa as mesmas linhas por ano e país. Os arquivos usam UTF-8 e ponto e vírgula.

O mapa e os filtros se inspiram no [INEO Global](https://github.com/SerfiusLab/ineo-website/blob/1d159a5b56104db157222cfe4128723339871155/ineo-global.html). Os limites cartográficos vêm do [Natural Earth](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/), em domínio público. Países e territórios pequenos permanecem na lista e no CSV mesmo quando a escala do mapa não os representa individualmente.

A base cruza o catálogo com as autorias do cache OpenAlex da mesma coleta. Um país estrangeiro é contado quando aparece nas afiliações de um coautor distinto e sem vínculo registrado com o IFSC naquela obra. Afiliações ausentes e listas de autorias truncadas podem reduzir a cobertura. Depois de atualizar o catálogo anual, regenere a base internacional com a pasta da coleta correspondente:

```bash
python3 scripts/gerar_ifsc_global.py /tmp/ifsc-openalex/AAAA-MM-DD
```

## Publicação

O workflow do GitHub Actions coleta os dados do OpenAlex diariamente às
06h43 no horário de São Paulo e também pode ser executado manualmente.
A publicação no GitHub Pages ocorre após a validação do catálogo e da
base internacional. O Observatório usa o mesmo catálogo atualizado.
As bases versionadas servem à prévia local, enquanto as bases atualizadas
pelo workflow são publicadas como parte do artefato do GitHub Pages.

Se configurado nas configurações do repositório, o segredo
`OPENALEX_API_KEY` é usado para as consultas. Sem a chave, o workflow
usa a cota anônima do OpenAlex.

## Teses e dissertações

A quarta página usa o conjunto `IFSC` da Biblioteca Digital de Teses e
Dissertações da USP, via OAI-PMH. A série usa a data de defesa desde 1994.
O gráfico mostra a série completa. A busca por autor, orientador, título
ou assunto, o tipo de trabalho e o intervalo de anos determinam a lista e
a exportação CSV. Assuntos são as palavras-chave depositadas. O CSV
inclui os resumos públicos devolvidos pela fonte, nas versões disponíveis.

Para gerar uma nova coleta, use um diretório de cache novo ou vazio:

```bash
python3 scripts/coletar_teses_usp.py --cache /tmp/ifsc-teses-usp-AAAA-MM-DD --saida site/teses-dados.json
```

Os arquivos `teses-resumos-*.json` são gerados ao lado do catálogo e
carregados sob demanda. O acervo da USP é versionado separadamente da
atualização diária do OpenAlex.
