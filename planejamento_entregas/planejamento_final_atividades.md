# Planejamento Final de Atividades - UniCheck (Baseado em Documentação + Código + Ciência de Dados)

**Período:** 29/04/2026 a 31/05/2026  
**Equipe executora:** Allan, Gustavo, Renan, Gio e Nicolas  
**Base considerada:** `UNICHECK vfinal (1) (1).pdf`, `Especificação do Sistema - Programação Avançada.docx.pdf`, `Cronograma (Silvio) (1).pdf` e código atual.

## O que já está implementado (estado real)

- **Banco de Dados:** estrutura relacional em uso pela API (`Usuarios`, `Turmas`, `Materias`, vínculos e solicitações), com CRUD funcional no módulo Admin.
- **App/API (produção atual):** login por perfil, solicitações de acesso/senha, dashboard Admin e gestão de usuários/turmas/matérias.
- **Ciência de Dados já implementada:** notebook `Programação-Avançada/analise_unicheck.ipynb` com:
  - ingestão e limpeza de dados (`usuarios_completo.csv`, `turmas.csv`, `materias_nomes.csv`, `questões_enem.csv`);
  - geração de base analítica de desempenho (`df_final`, 1050 interações);
  - métricas de acerto/tempo e gráficos para análise.
- **Pendente principal de CD:** integração do pipeline analítico com dados reais do fluxo de prova/QR no app (ainda sem API de predição em produção).

---

## Cronograma semanal revisado (com foco em Ciência de Dados)

### Semana 1 (29/04 a 03/05) - Consolidação da base e alinhamento técnico

| Integrante | Entregas da semana | Tempo |
|---|---|---|
| **Allan** | Padronizar rotas/API para registrar eventos úteis para análise (respostas, tempos, notas) e revisar schema SQL já existente | **14h** |
| **Gustavo** | Preparar telas do Professor para registrar dados de prova/correção que alimentam a base analítica | **16h** |
| **Renan** | Preparar telas do Aluno para capturar dados de interação e presença associados à análise | **16h** |
| **Gio** | Auditar notebook de CD já feito, validar métricas e mapear lacunas entre simulação e dados reais | **10h** |
| **Nicolas** | Atualizar TCC (metodologia/resultados) com o que já existe em CD e banco de dados | **10h** |

**Carga estimada total:** **66h**

### Semana 2 (04/05 a 10/05) - Dados reais e integração App/API/SQL

| Integrante | Entregas da semana | Tempo |
|---|---|---|
| **Allan** | Implementar persistência de respostas/tempos/notas em tabelas finais para analytics | **16h** |
| **Gustavo** | Finalizar fluxo Professor (início/fim de prova, correção/QR) garantindo gravação de dados analíticos | **20h** |
| **Renan** | Finalizar fluxo Aluno (submissão/leitura de QR) garantindo rastreabilidade de dados | **20h** |
| **Gio** | Executar testes de qualidade de dados (completude, consistência e duplicidade) | **12h** |
| **Nicolas** | Documentar dicionário de dados analíticos e evidências de integração no TCC | **10h** |

**Carga estimada total:** **78h**

### Semana 3 (11/05 a 17/05) - Pipeline analítico do UniCheck

| Integrante | Entregas da semana | Tempo |
|---|---|---|
| **Allan** | Expor endpoint interno para exportação/consulta de dados consolidados (base para análise) | **14h** |
| **Gustavo** | Ajustar UX do Professor para exibir resumo de desempenho por turma/prova | **16h** |
| **Renan** | Ajustar UX do Aluno para feedback de nota/histórico com dados consistentes | **16h** |
| **Gio** | Evoluir notebook para consumir dados reais e gerar EDA final (acerto, tempo, dificuldade, turma) | **14h** |
| **Nicolas** | Redigir seção de resultados quantitativos (gráficos, interpretação e limitações) | **10h** |

**Carga estimada total:** **70h**

### Semana 4 (18/05 a 24/05) - Validação e qualidade final

| Integrante | Entregas da semana | Tempo |
|---|---|---|
| **Allan** | Correções finais de API/SQL e hardening de consultas analíticas | **14h** |
| **Gustavo** | Correções finais no módulo Professor e no fluxo de coleta de dados | **14h** |
| **Renan** | Correções finais no módulo Aluno e no fluxo de coleta de dados | **14h** |
| **Gio** | Validação cruzada dos indicadores (app x banco x notebook) e relatório de QA de dados | **12h** |
| **Nicolas** | Revisar coerência entre objetivo, metodologia e resultados de CD no TCC | **12h** |

**Carga estimada total:** **66h**

### Semana 5 (25/05 a 31/05) - Fechamento, entrega e apresentação

| Integrante | Entregas da semana | Tempo |
|---|---|---|
| **Allan** | Checklist final de deploy API/SQL e scripts de extração de dados para banca | **12h** |
| **Gustavo** | Ajustes finais do Professor e roteiro de demonstração funcional | **12h** |
| **Renan** | Ajustes finais do Aluno e roteiro de demonstração funcional | **12h** |
| **Gio** | Consolidar dashboard/gráficos finais e evidências de testes para defesa | **10h** |
| **Nicolas** | Fechamento final do TCC (ABNT, figuras, anexos e versão de submissão) | **10h** |

**Carga estimada total:** **56h**

---

## Marcos de validação (incluindo Ciência de Dados)

- **03/05:** modelo de dados analíticos fechado e mapeado com o banco já existente.
- **10/05:** fluxos Professor/Aluno gravando dados reais para análise.
- **17/05:** pipeline analítico com EDA atualizado usando dados reais do UniCheck.
- **24/05:** indicadores validados (consistência entre app, API, SQL e notebook).
- **31/05:** entrega final com sistema funcional + evidências analíticas + TCC atualizado.
