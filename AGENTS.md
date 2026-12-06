# Publicações do IFSC

O projeto prepara um catálogo de publicações dos docentes do Instituto de Física de São Carlos (USP). Leia o README para localizar as referências e conhecer as decisões ainda em aberto.

Use os agentes locais de `.codex/agents/` para tarefas delimitadas. Envie a pergunta, os arquivos relevantes e a entrega esperada. Peça um resumo com caminhos e evidências. O agente principal integra os resultados e evita repetir a investigação já delegada.

- `ifsc_dados` examina a lista de docentes, as fontes bibliográficas e a associação entre pessoas e publicações.
- `ifsc_interface` implementa a interface e os filtros em `site/`.
- `ifsc_revisao` verifica dados e interface em modo de leitura.

Quando houver trabalho em paralelo, delimite os arquivos de cada agente. Mantenha dados demonstrativos identificados e registre fonte, data e cobertura dos dados reais. Trate artigos com vários docentes do IFSC como uma única publicação, preservando todos os vínculos verificados.
