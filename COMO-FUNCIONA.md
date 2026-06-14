# UniCheck — Documentação técnica para estudo (TCC)

**Sistema de gestão acadêmica e correção automática de provas objetivas (OMR)**  
Versão do documento: junho/2026 · Stack: React Native (Expo) + Node.js (Express) + Microsoft SQL Server

---

## Sumário

1. [Introdução e objetivos do sistema](#1-introdução-e-objetivos-do-sistema)
2. [Arquitetura em camadas](#2-arquitetura-em-camadas)
3. [Estrutura do repositório](#3-estrutura-do-repositório)
4. [Modelo de dados (banco SQL Server)](#4-modelo-de-dados-banco-sql-server)
5. [Perfis de usuário e fluxos principais](#5-perfis-de-usuário-e-fluxos-principais)
6. [API REST — visão geral](#6-api-rest--visão-geral)
7. [Autenticação, senhas, inativação e LGPD](#7-autenticação-senhas-inativação-e-lgpd)
8. [Criptografia de dados pessoais (PII)](#8-criptografia-de-dados-pessoais-pii)
9. [Fuso horário e datas](#9-fuso-horário-e-datas)
10. [Painel administrador, gráficos, relatórios e auditoria](#10-painel-administrador-gráficos-relatórios-e-auditoria)
11. [Turmas, matérias e grade curricular](#11-turmas-matérias-e-grade-curricular)
12. [Provas, capa OMR e PDF](#12-provas-capa-omr-e-pdf)
13. [Correção OMR (Optical Mark Recognition)](#13-correção-omr-optical-mark-recognition)
14. [Banco de questões e materiais](#14-banco-de-questões-e-materiais)
15. [Agenda, trabalhos e boletim](#15-agenda-trabalhos-e-boletim)
16. [Aplicativo móvel (React Native)](#16-aplicativo-móvel-react-native)
17. [E-mail e recuperação de senha](#17-e-mail-e-recuperação-de-senha)
18. [Migrações e scripts de manutenção](#18-migrações-e-scripts-de-manutenção)
19. [Segurança — resumo para o TCC](#19-segurança--resumo-para-o-tcc)
20. [Glossário](#20-glossário)
21. [Referência rápida de arquivos](#21-referência-rápida-de-arquivos)

---

## 1. Introdução e objetivos do sistema

O **UniCheck** é uma solução voltada ao ambiente acadêmico (ex.: Fatec) que integra:

- **Cadastro e gestão** de alunos, professores, turmas e matérias;
- **Criação de provas** com questões de múltipla escolha (A–E), inclusive com imagens no enunciado;
- **Geração de folha de respostas (capa OMR)** para leitura automática por foto;
- **Correção automática** comparando marcações do aluno com o gabarito;
- **Publicação de notas** e revisão para o aluno (com PDF e figuras);
- **Trilha de auditoria** das ações do administrador;
- **Indicadores e gráficos** (pizza, torre, linha, barras) e **relatórios PDF** filtrados por período;
- **Inativação de usuários** (soft delete) com reativação controlada pelo administrador.

Do ponto de vista do TCC, o sistema exemplifica uma arquitetura **cliente-servidor** com processamento de imagem no backend, persistência relacional e preocupações de **privacidade** (criptografia de PII) e **rastreabilidade** (logs de admin).

---

## 2. Arquitetura em camadas

```mermaid
flowchart TB
    subgraph cliente["Camada de apresentação"]
        APP["app-unichek\nExpo / React Native"]
    end
    subgraph servidor["Camada de aplicação"]
        API["api-unichek\nExpress.js"]
        OMR["omrDemo.js\nanálise de imagem"]
        HTML["capaProvaHtml.js\nPDF via HTML"]
        DP["dataProtection.js\nPII + senhas"]
    end
    subgraph dados["Camada de dados"]
        SQL["SQL Server\nUnichek"]
    end
    subgraph externos["Serviços externos"]
        SMTP["Gmail SMTP\ne-mail transacional"]
    end
    APP -->|"HTTP/JSON\nporta 3000"| API
    API --> OMR
    API --> HTML
    API --> DP
    API --> SQL
    API --> SMTP
```

| Camada | Tecnologia | Responsabilidade |
|--------|------------|------------------|
| Cliente | React Native + Expo | UI, câmera, impressão PDF local |
| API | Node.js 22+ / Express 5 | Regras de negócio, segurança, OMR |
| Dados | SQL Server (Somee ou local) | Persistência, integridade referencial |
| Config | `.env` (não versionado) | Chave AES, credenciais SMTP |

**Comunicação:** o app não acessa o banco diretamente. Toda operação passa pela API, que valida perfil (`tipo`: `aluno`, `professor`, `admin`) implicitamente pelas rotas (ex.: `/professor/:id/...`).

---

## 3. Estrutura do repositório

```
UniCheck/
├── app-unichek/          # Aplicativo móvel
│   ├── App.js            # Navegação por estado (sem React Navigation em árvore única)
│   ├── src/
│   │   ├── config/api.js # URL base da API (IP da máquina do servidor)
│   │   ├── screens/      # Telas por perfil (Admin, Professor, Aluno, Home)
│   │   ├── components/   # AppButton, AdminGraficos, Error boundary, preview OMR
│   │   ├── hooks/        # useHardwareBack, useEdgeToEdgeScreen
│   │   └── utils/        # fetchJson, relatorioAdminHtml, nomeArquivoPdf
│   └── package.json
├── api-unichek/          # Backend
│   ├── index.js          # Entry → src/index.js
│   ├── sql/
│   │   ├── migrations/   # Evolução do schema
│   │   └── schema/       # setup_banco.sql
│   ├── scripts/
│   │   ├── migrations/   # npm run migrate-*
│   │   └── seeds/        # Dados demo / turma piloto
│   └── src/
│       ├── index.js      # Rotas professor, aluno, login
│       ├── routes/adminRoutes.js
│       ├── services/     # admin, audit, analytics, relatorio, email, crypto, PII
│       └── lib/          # omrDemo, capaProvaHtml, dateTimeBr
├── setup_banco.sql       # Schema inicial exportado
├── COMO-FUNCIONA.md      # Este documento
└── documentação/         # Scripts auxiliares (PDF, etc.)
```

---

## 4. Modelo de dados (banco SQL Server)

### 4.1 Núcleo acadêmico

| Tabela | Descrição | Relacionamentos principais |
|--------|-----------|----------------------------|
| `Usuarios` | Alunos, professores, admins | `id_turma` (aluno), RA + tipo; **`ativo`** (1 = ativo, 0 = inativo) |
| `Turmas` | Turmas/semestres (`nome_turma`, `periodo`) | — |
| `Materias` | Disciplinas | — |
| `Professor_Turmas` | N:N professor ↔ turma | — |
| `Materia_Turmas` | N:N matéria ↔ turma | — |
| `Materia_Professores` | N:N matéria ↔ professor | — |

### 4.2 Provas e correção

| Tabela | Descrição |
|--------|-----------|
| `Provas` | Cabeçalho: título, professor, matéria, turma, `dt_criacao`, **`data_prova`** (DATE) |
| `Questoes_Prova` | Enunciado, opções A–E, gabarito, `imagem` opcional |
| `Correcoes_Prova_Omr` | Nota, foto da folha, `detalhes_json` (questão a questão) |
| `Questoes_Banco` | Repositório reutilizável de questões por matéria |

### 4.3 Operacional

| Tabela | Descrição |
|--------|-----------|
| `SolicitacoesAcesso` | Pedidos de cadastro (pendente/aprovado/rejeitado) |
| `SolicitacoesSenha` | Reset de senha com código por e-mail |
| `Audit_Log` | Auditoria administrativa |
| `Turma_Materiais` | Arquivos publicados na turma |
| `Trabalhos_Notas` | Notas de trabalhos avulsos |
| `Grade_Curricular_Config` / `Grade_Curricular_Conteudos` | Grade por turma |
| `Agenda_Eventos` / `Agenda_Atividade_Respostas` | Calendário e atividades online |

### 4.4 Diagrama simplificado (provas)

```mermaid
erDiagram
    Usuarios ||--o{ Provas : "id_professor"
    Turmas ||--o{ Provas : "id_turma"
    Materias ||--o{ Provas : "id_materia"
    Provas ||--|{ Questoes_Prova : "id_prova"
    Provas ||--o{ Correcoes_Prova_Omr : "id_prova"
    Usuarios ||--o{ Correcoes_Prova_Omr : "id_aluno"
```

---

## 5. Perfis de usuário e fluxos principais

### 5.1 Administrador

1. Login (`POST /login`, `tipo: admin`);
2. Dashboard com contadores (`GET /admin/dashboard-resumo`), incluindo **usuários inativos**;
3. Gerencia usuários (**inativar** / **reativar** / excluir permanentemente), turmas, matérias, grade, solicitações;
4. **Indicadores e gráficos** (`GET /admin/dashboard-graficos`) — comunidade, provas, notas OMR, banco, auditoria;
5. **Relatório PDF** (`GET /admin/relatorio`) — escopo geral ou por área, filtro por dia/mês/ano/intervalo;
6. Consulta auditoria (`GET /admin/auditoria-logs`).

### 5.2 Professor

1. Login → home com turmas vinculadas;
2. Cria prova, imprime capa/PDF;
3. Fotografa folha corrigida → OMR → publica nota;
4. Banco de questões, materiais, trabalhos, médias.

### 5.3 Aluno

1. Login (ou solicita acesso → admin aprova);
2. Vê correções, boletim, materiais, agenda;
3. Pode revisar prova corrigida (PDF com gabarito e figuras).

```mermaid
sequenceDiagram
    participant A as App
    participant API as API Express
    participant DB as SQL Server
    A->>API: POST /login { ra, senha, tipo }
    API->>DB: SELECT Usuarios WHERE ra e tipo
    API->>API: bcrypt.compare + descriptografar PII
    API-->>A: { success, user }
    A->>A: Navega HOME_ALUNO / PROFESSOR / DASHBOARD_ADM
```

---

## 6. API REST — visão geral

- **Base:** `http://<IP>:3000` (configurado em `app-unichek/src/config/api.js`);
- **Formato:** JSON (`Content-Type: application/json`), exceto upload OMR (`multipart/form-data`);
- **Padrão de resposta:** `{ success: true|false, message?, ...dados }`;
- **CORS:** habilitado para desenvolvimento mobile.

### Grupos de rotas (amostra)

| Prefixo | Exemplos | Perfil |
|---------|----------|--------|
| `/login`, `/auth/*` | Login, troca de senha | Todos |
| `/admin/*` | Usuários, turmas, gráficos, relatório, auditoria | Admin |
| `/professor/:pid/*` | Provas, OMR, materiais | Professor |
| `/aluno/:aid/*` | Correções, boletim | Aluno |
| `/solicitar-acesso` | Cadastro pendente | Público |
| `/recuperar-senha/*` | Código por e-mail | Público |

O arquivo `index.js` concentra rotas de professor/aluno; `adminRoutes.js` registra rotas administrativas via `registerAdminRoutes(app, deps)`.

---

## 7. Autenticação, senhas, inativação e LGPD

### 7.1 Fluxo de login

```javascript
// api-unichek/src/index.js — simplificado
async function autenticarUsuarioPorRa(pool, ra, senha, tipo) {
    const result = await pool.request()
        .input('ra', sql.VarChar, ra)
        .input('tipo', sql.VarChar, tipo)
        .query(`SELECT id, nome, ra, email, tipo, senha, ativo, ... FROM Usuarios
                WHERE ra = @ra AND LOWER(tipo) = LOWER(@tipo)`);
    if (!result.recordset.length) return { status: 'invalido' };
    const row = result.recordset[0];
    const ok = await dp.verificarSenha(senha, row.senha);
    if (!ok) return { status: 'invalido' };
    if (row.ativo === 0) return { status: 'inativo' };
    // Migra senha legada em texto para bcrypt no primeiro login
    const novoHash = await dp.hashSenhaSeNecessario(senha, row.senha);
    if (novoHash) { /* UPDATE senha */ }
    return { status: 'ok', row };
}
```

**Resposta quando a conta está inativa** (`codigo: usuario_inativo`):

```json
{
  "success": false,
  "codigo": "usuario_inativo",
  "message": "Sua conta está inativa. Na tela inicial, use \"Solicitar acesso\" para pedir reativação ao administrador."
}
```

### 7.2 Inativação e reativação de usuários (junho/2026)

| Ação | Rota | Comportamento |
|------|------|---------------|
| Inativar | `POST /admin/usuarios/:id/inativar` | `ativo = 0`; usuário não faz login |
| Reativar | `POST /admin/usuarios/:id/reativar` | `ativo = 1`; senha volta para `1234` + troca obrigatória |
| Excluir | `DELETE /admin/usuarios/:id` | Só permitido se **já inativo**; remove dependências e registro |
| Cadastro com RA existente inativo | `POST /admin/usuarios` | **Reativa** o cadastro antigo em vez de duplicar |

Coluna SQL: `Usuarios.ativo BIT NOT NULL DEFAULT 1` — migração `npm run migrate-usuario-ativo`.

```mermaid
flowchart LR
    A[Usuário ativo] -->|Inativar| B[ativo = 0]
    B -->|Login| C[App avisa: Solicitar acesso]
    B -->|Admin reativar| D[ativo = 1, senha 1234]
    B -->|Admin cadastra mesmo RA| D
    B -->|Excluir permanente| E[DELETE]
```

### 7.3 Armazenamento de senha

- **Algoritmo:** bcrypt, 12 rounds (`passwordService.js`);
- **Prefixo no banco:** `$2a$`, `$2b$` ou `$2y$`;
- **Senha inicial** (cadastro admin): `1234` + flag `precisa_alterar_senha = 1`;
- **Compatibilidade:** senhas antigas em texto puro ainda validam uma vez e são regravadas com hash.

### 7.4 Requisitos da senha escolhida pelo usuário

| Regra | Implementação |
|-------|----------------|
| Mínimo 8 caracteres | `validarSenhaRequisitos()` |
| Pelo menos 1 letra | regex `/[a-zA-Z]/` |
| Pelo menos 1 número | regex `/[0-9]/` |

Rotas que exigem requisitos: `POST /auth/definir-nova-senha-obrigatoria`, senha nova no `PUT /admin/usuarios/:id` (se informada).

`GET /auth/requisitos-senha` retorna a mensagem para exibir no app.

### 7.5 Edição de usuário sem corromper a senha

Problema corrigido: um único `UPDATE` com `ISNULL(@senha, senha)` podia falhar se o driver enviasse string vazia.

**Solução atual** (`adminService.js`):

1. `UPDATE` apenas de nome, RA, e-mail, tipo, turma;
2. Se o admin digitou nova senha → segundo `UPDATE` só da coluna `senha`.

```javascript
await new sql.Request(transaction)
    .input('nome', sql.NVarChar, grava.nome)
    // ... demais campos, SEM senha
    .query(`UPDATE Usuarios SET nome=@nome, ra=@ra, email=@email, ... WHERE id=@id`);

if (senhaNovaHash) {
    await new sql.Request(transaction)
        .input('senha', sql.VarChar, senhaNovaHash)
        .query(`UPDATE Usuarios SET senha=@senha, precisa_alterar_senha=0 WHERE id=@id`);
}
```

---

## 8. Criptografia de dados pessoais (PII)

### 8.1 O que é criptografado

| Campo | Tabela | Algoritmo |
|-------|--------|-----------|
| `nome` | `Usuarios`, `SolicitacoesAcesso` | AES-256-GCM |
| `email` | idem | AES-256-GCM |
| `codigo_verificacao` | `SolicitacoesSenha` | AES-256-GCM |

**Não criptografado:** `ra` (usado em login), `senha` (hash bcrypt), conteúdo de provas.

### 8.2 Formato no banco

```
enc:v1:<base64(iv_12_bytes + tag_16_bytes + ciphertext)>
```

Implementação: `api-unichek/cryptoService.js`  
Chave: variável de ambiente `DATA_ENCRYPTION_KEY` (32 bytes em Base64).

### 8.3 Camada de aplicação

```javascript
// api-unichek/dataProtection.js
function descriptografarUsuario(row) {
    return {
        ...row,
        nome: crypto.descriptografarCampoSeguro(row.nome, fallbackNome),
        email: crypto.descriptografarCampoSeguro(row.email, ''),
    };
}

function prepararUsuarioParaBanco({ nome, email, ... }) {
    return {
        nome: criptografarPiiParaBanco(nome), // não duplica enc:v1
        email: email ? criptografarPiiParaBanco(email) : null,
    };
}
```

**Regra de ouro para o TCC:** o banco guarda ciphertext; **somente a API** descriptografa antes de enviar JSON ao app ou montar HTML do PDF.

### 8.4 PDF da prova

```javascript
// Rota pdf-completo / capa
const row = dp.descriptografarCamposPii(cab.recordset[0]);
const html = montarHtmlProvaCompleta({
    professorNome: row.nome_professor, // legível no PDF
    ...
});
```

---

## 9. Fuso horário e datas

Servidores em nuvem (ex.: Somee) costumam gravar `GETDATE()` em **UTC**. Exibir com `new Date()` no Node sem fuso gera erro de **2–3 horas** para o Brasil.

**Módulo:** `dateTimeBr.js` — fuso `America/Sao_Paulo`.

```javascript
function parseDataSql(val) {
    // String "2026-05-19 22:00:00" → interpretada como horário de Brasília
    return new Date(`${y}-${mo}-${d}T${h}:${mi}:${se}-03:00`);
}

function formatarDataHoraBr(val) {
    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    }).format(parseDataSql(val));
}
```

**Usos:** capa da prova, auditoria, prazo de substituição de correção OMR (`mesmoDiaBr`).

**Coluna SQL DATE (`data_prova`):** o driver devolve meia-noite UTC; usar `formatarDataSqlSomenteData` / `extrairIsoDataSql` para **não exibir 1 dia a menos** no PDF.

---

## 10. Painel administrador, gráficos, relatórios e auditoria

### 10.1 Indicadores e gráficos (`GraficosAdmin.js`)

- **Rota:** `GET /admin/dashboard-graficos` → `adminAnalyticsService.js`;
- **Tipos:** pizza/rosca (SVG via `react-native-svg`), torre, linha, barras horizontais;
- **KPIs:** média geral OMR, correções, questões no banco, **usuários inativos**;
- Contagens de usuários consideram apenas `ativo = 1`.

### 10.2 Relatório PDF administrativo

- **Rota:** `GET /admin/relatorio?escopo=&periodo=&...`;
- **Escopos:** geral, usuarios, provas, notas, agenda, auditoria, conteudo;
- **Períodos:** todo histórico, hoje, dia, mês, ano, intervalo customizado;
- App monta HTML (`relatorioAdminHtml.js`) e exporta com `expo-print` + `expo-sharing`.

### 10.3 Tabela `Audit_Log`

| Coluna | Significado |
|--------|-------------|
| `categoria` | `usuario`, `turma`, `materia`, `solicitacao`, `material` |
| `acao` | `cadastro`, `atualizacao`, `exclusao`, `membros_alunos`, etc. |
| `descricao` | Texto legível para o admin |
| `detalhes_json` | Payload extra (IDs, flags) |
| `nome_executor` | Quem executou (do request ou fallback) |
| `dt_evento` | Data/hora do evento |

### 10.4 Registro de evento

```javascript
// api-unichek/auditService.js
async function registrarAuditoria(pool, opts) {
    await pool.request()
        .input('cat', sql.NVarChar(60), opts.categoria)
        .input('acao', sql.NVarChar(80), opts.acao)
        .input('desc', sql.NVarChar(500), opts.descricao)
        // ...
        .query(`INSERT INTO dbo.Audit_Log (...)`);
}
```

Falha na auditoria **não derruba** a operação principal (try/catch com log).

### 10.5 Operações auditadas (lista principal)

- CRUD de usuários (**inativação**, **reativação**, exclusão);
- Aprovação/rejeição de solicitação de acesso;
- Redefinição de senha pelo admin;
- CRUD de matérias e turmas (incl. grupo de semestres);
- Atualização de elenco de alunos/professores;
- Grade curricular e ementa PDF;
- Publicação de material (rota professor também registra).

---

## 11. Turmas, matérias e grade curricular

### 11.1 Turmas em “grupos”

Um **curso** pode ter vários registros em `Turmas`:

- Ex.: `Engenharia - Manhã - 1° Semestre`, `... - 2° Semestre`;
- Criação: `POST /admin/turmas` com `semestres: N`;
- Edição em lote: `PUT /admin/turmas/GRUPO/editar`.

### 11.2 Vínculo de alunos

Aluno tem **um** `id_turma` em `Usuarios`. O elenco do curso inteiro atualiza alunos para o **primeiro semestre** do grupo (`PUT /admin/turmas/:id/membros-alunos`).

### 11.3 Grade curricular

`PUT /admin/grade-curricular/turmas/:idTurma/materias`:

- Lista de `materias_ids`;
- Objeto `conteudos` por matéria (texto semestre/bimestre, professor, PDF ementa);
- Persistido em `Grade_Curricular_Conteudos`.

---

## 12. Provas, capa OMR e PDF

### 12.1 Nomes de arquivo PDF (junho/2026)

Utilitário `nomeArquivoPdf.js`:

| Documento | Padrão |
|-----------|--------|
| Prova | `{titulo}.pdf` |
| Gabarito aluno | `Gabarito {titulo} - {nomeAluno}.pdf` |
| Relatório admin | `Relatorio UniCheck {escopo} {periodo}.pdf` |

### 12.2 Capa da prova

- Inclui **nome da turma**, matéria, data, professor e título;
- Logo em Base64 no HTML.

### 12.3 Data da prova

- Campo **`data_prova`** na criação da prova (API: `AAAA-MM-DD`)
- App: máscara **DD-MM-AAAA** com hífens automáticos + seletor de calendário (`DateTimePicker`)
- Migração: `npm run migrate-provas-data-prova`
- Exibida na capa OMR e no PDF completo

---

### 12.4 Ciclo de vida da prova (diagrama)

```mermaid
flowchart TD
    A[Criar prova + questões] --> B[Gerar capa OMR HTML]
    B --> C[Imprimir / aplicar prova]
    C --> D[Aluno marca folha]
    D --> E[Foto + POST corrigir-omr]
    E --> F[Nota em Correcoes_Prova_Omr]
    F --> G[Aluno vê revisão/PDF]
```

### 12.5 Capa OMR (`capaProvaHtml.js`)

- Campos: matéria, data, nome do professor, título;
- Grade de bolhas A–E × N questões;
- Versão professor: `?versao=professor` preenche gabarito nas bolhas;
- Logo embutido em Base64 no HTML.

### 12.6 PDF no dispositivo

A API devolve **HTML completo** (`text/html`), não PDF binário:

1. `GET /professor/:pid/provas/:idProva/pdf-completo`;
2. App usa `expo-print` (`Print.printToFileAsync`) para converter HTML → PDF local.

Isso evita dependência de headless Chrome no servidor.

---

## 13. Correção OMR (Optical Mark Recognition)

### 13.1 Entrada

- Imagem JPEG/PNG da folha fotografada;
- `POST /professor/:pid/provas/:idProva/corrigir-omr` (multipart ou Base64);
- Opcional: revisão manual do professor (`extras`, imagens por questão).

### 13.2 Pipeline (`omrDemo.js`)

1. **Pré-processamento** com `sharp` (escala de cinza, contraste);
2. **Detecção de região** da grade de respostas;
3. **Amostragem** de escuridão em cada bolha (A–E × linhas);
4. **Regra de marcação:** uma alternativa = resposta; duas ou mais = **múltipla marcação** (conta como erro);
5. **Comparação** com `Questoes_Prova.alternativa_correta`;
6. **Nota** proporcional (0–10) e gravação em `Correcoes_Prova_Omr`.

### 13.3 Substituição no mesmo dia

Regra de negócio: correção só pode ser **substituída** no mesmo dia civil (Brasília) da publicação — `dataCorrecaoPermiteSubstituicaoHoje` / `mesmoDiaBr`.

### 13.4 Payload de detalhes

```json
{
  "v": 2,
  "imagem_pdf_meio": "data:image/jpeg;base64,...",
  "questoes": [
    {
      "ordem": 1,
      "marcada": "B",
      "gabarito": "C",
      "acertou": false,
      "alerta_multi_marca": false
    }
  ]
}
```

---

## 14. Banco de questões e materiais

- **`Questoes_Banco`:** questões reutilizáveis por matéria e professor criador;
- **Imagens no enunciado:** colunas `imagem`, `imagem_altura` (migração `migrate-questoes-imagem`);
- Montagem de prova: modo manual, **seleção do banco** ou sorteio;
- Importação/seeds: `seed-questoes-banco-enem.js`, ENEM;
- **`Turma_Materiais`:** upload Base64 (PDF, Office, imagens) vinculado à turma e matéria.

---

## 15. Agenda, trabalhos e boletim

| Funcionalidade | Tabela / rota |
|----------------|---------------|
| Eventos calendário | `Agenda_Eventos` |
| Respostas atividade online | `Agenda_Atividade_Respostas` |
| Trabalhos com nota | `Trabalhos_Notas` |
| Boletim aluno | agrega correções OMR + trabalhos por matéria |

---

## 16. Aplicativo móvel (React Native)

### 16.1 Navegação

`App.js` usa **estado local** `telaAtual` (string), não React Navigation:

```javascript
const [telaAtual, setTelaAtual] = useState('HOME');
// Ex.: 'LOGIN_ALUNO', 'HOME_PROFESSOR', 'CORRIGIR_PROVA', ...
```

Vantagem: simplicidade para TCC; desvantagem: sem histórico de pilha nativa.

### 16.2 Configuração da API

```javascript
// app-unichek/src/config/api.js
export async function getApiUrl() {
  return 'http://192.168.x.x:3000'; // IP da máquina que roda npm start
}
```

### 16.3 Telas por perfil (referência)

| Perfil | Telas principais |
|--------|------------------|
| Admin | `DashboardAdmin`, `GraficosAdmin`, `GerenciarUsuarios`, `GerenciarTurmas`, `GerenciarMaterias`, `GerenciarGradeCurricular`, `GerenciarSolicitacoes`, `LogsAuditoriaAdmin` |
| Professor | `HomeProfessor`, `CriarProvaProfessor`, `CorrigirProvaProfessor`, `BancoQuestoesProfessor`, `MediasTurmasProfessor`, ... |
| Aluno | `HomeAluno`, `CorrecoesProvaAluno`, `BoletimAluno`, `MateriaisAluno`, ... |

### 16.4 Componentes de UI compartilhados (junho/2026)

| Componente | Função |
|------------|--------|
| `AppButton` | Botão primário, outline, ghost, danger, link |
| `AppNavCard` | Card de navegação nos menus (variante `featured` para destaque) |
| `AppChipButton` | Atalhos horizontais compactos |
| `AdminGraficos.js` | Painéis, pizza SVG, torre, linha, barras, KPIs |
| `theme/appButtons.js` | Estilos compartilhados (radius, sombras leves) |

### 16.5 Layout edge-to-edge e botão voltar Android

- **`useEdgeToEdgeScreen`:** preenche a status bar com a cor do header em todas as telas;
- **`App.js`:** `SafeAreaView` com `edges={['left','right','bottom']}` — topo controlado por tela;
- **`useHardwareBack`:** botão voltar do Android navega dentro do app (pilha de telas/modais) antes de sair.

### 16.6 Login e sessão

| Recurso | Implementação |
|---------|----------------|
| Salvar login | `AsyncStorage` — RA por portal (`aluno`, `professor`, `admin`); senha **nunca** salva |
| Trocar RA | Link na tela de login quando RA está salvo |
| Sair da conta | `Alert.alert` de confirmação antes do logout |
| Componentes | `src/components/LoginCamposAcesso.js`, `src/utils/savedLogin.js` |

### 16.7 Tratamento de erros

`AppErrorBoundary` captura exceções React e evita fechamento abrupto do app.

---

## 17. E-mail e recuperação de senha

### 17.1 Configuração

Variáveis em `api-unichek/.env`: `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, etc.  
Serviço: `emailService.js` (Nodemailer).

### 17.2 Fluxo recuperação (2 etapas)

1. `POST /recuperar-senha/solicitar` — valida RA + e-mail, envia código 6 dígitos;
2. `POST /recuperar-senha/confirmar-codigo` — valida código;
3. Admin redefine para `1234` em `POST /admin/solicitacoes-senha/:id/redefinir`.

Código armazenado criptografado (`criptografarCodigoRecuperacao`).

---

## 18. Migrações e scripts de manutenção

| Comando | Função |
|---------|--------|
| `npm start` | Sobe API na porta 3000 |
| `npm run migrate-schema-app` | Tabelas de provas, correções, etc. |
| `npm run migrate-criptografia-dados` | Cifra PII + bcrypt em massa |
| `npm run migrate-auditoria` | Cria `Audit_Log` |
| `npm run migrate-correcoes-criado-em` | Coluna `criado_em` em correções |
| `npm run migrate-provas-data-prova` | Coluna `data_prova` em Provas |
| `npm run migrate-usuario-ativo` | Coluna `ativo` em Usuarios |
| `npm run migrate-questoes-imagem` | Imagens em questões do banco/prova |
| `npm run seed:turma-sidnei` | Turma piloto Estrutura de Dados |

Scripts SQL idempotentes (`IF NOT EXISTS`) permitem evolução sem recriar o banco.

---

## 19. Segurança — resumo para o TCC

| Tópico | Medida no UniCheck |
|--------|-------------------|
| Confidencialidade | AES-GCM para nome/e-mail; bcrypt para senha |
| Integridade | FK no SQL; validação de gabarito no OMR |
| Disponibilidade | Hospedagem Somee; dependência de rede no app |
| Rastreabilidade | `Audit_Log` para ações admin (incl. inativação/reativação) |
| Autenticação | RA + senha + tipo de perfil |
| LGPD | Minimização (RA em claro por necessidade de login); cifra de PII sensível |

**Limitações conhecidas (citar no TCC):**

- API sem JWT em todas as rotas (confiança no ID na URL + rede local);
- Chave AES em arquivo `.env` (proteger servidor);
- OMR sensível a iluminação e enquadramento da foto.

---

## 20. Glossário

| Termo | Significado |
|-------|-------------|
| **OMR** | Optical Mark Recognition — leitura de marcações em bolhas |
| **PII** | Personally Identifiable Information (dados pessoais) |
| **RA** | Registro acadêmico usado como login |
| **Gabarito** | Alternativa correta (A–E) de cada questão |
| **Capa** | Folha de respostas com bolhas OMR |
| **Soft delete** | Inativação (`ativo = 0`) em vez de exclusão imediata de usuários |
| **PII em repouso** | Dados cifrados no banco SQL |

---

## 21. Referência rápida de arquivos

| Arquivo | Linhas de responsabilidade (aprox.) |
|---------|-------------------------------------|
| `api-unichek/src/index.js` | Rotas globais, login, turmas admin, professor, aluno |
| `api-unichek/src/routes/adminRoutes.js` | `/admin/usuarios`, inativar/reativar, matérias, grade |
| `api-unichek/src/services/adminService.js` | Transações de usuário, inativação, reativação |
| `api-unichek/src/services/adminAnalyticsService.js` | Agregações para gráficos admin |
| `api-unichek/src/services/adminRelatorioService.js` | Dados do relatório PDF |
| `api-unichek/src/lib/omrDemo.js` | Visão computacional da folha |
| `api-unichek/src/lib/capaProvaHtml.js` | Template HTML/CSS da prova |
| `api-unichek/src/services/dataProtection.js` | Ponte criptografia + senha |
| `app-unichek/App.js` | Router manual de telas + SafeArea |
| `app-unichek/src/components/AdminGraficos.js` | Gráficos pizza/torre/linha |
| `app-unichek/src/screens/Administrador/GraficosAdmin.js` | Tela de indicadores |
| `app-unichek/src/screens/Administrador/GerenciarUsuarios.js` | CRUD + inativos |
| `app-unichek/src/screens/Professor/CorrigirProvaProfessor.js` | UX de correção OMR |
| `app-unichek/src/utils/nomeArquivoPdf.js` | Nomes padronizados de PDF |
| `app-unichek/src/utils/relatorioAdminHtml.js` | HTML do relatório admin |
| `documentação/gerar-como-funciona-pdf.js` | Gera `COMO-FUNCIONA.html` para estudo |

---

## Apêndice A — Exemplo de requisição de login

**Request:**

```http
POST /login HTTP/1.1
Content-Type: application/json

{
  "ra": "900000001",
  "senha": "1234",
  "tipo": "aluno"
}
```

**Response (sucesso):**

```json
{
  "success": true,
  "user": {
    "id": 37,
    "nome": "Allan",
    "ra": "900000001",
    "email": "aluno@fatec.sp.gov.br",
    "tipo": "aluno",
    "id_turma": 5,
    "precisa_alterar_senha": true
  }
}
```

---

## Apêndice B — Checklist para demonstração no TCC

1. [ ] API rodando com `.env` (chave + SMTP);
2. [ ] App apontando para IP correto em `api.js`;
3. [ ] Admin cadastra turma e aluno;
4. [ ] Professor cria prova e gera PDF;
5. [ ] Foto da folha → correção OMR → nota no app aluno;
6. [ ] Logs de auditoria visíveis no admin;
7. [ ] Nome legível no PDF (não `enc:v1:...`);
8. [ ] Gráficos admin carregam KPIs (incl. inativos);
9. [ ] Inativar usuário → login bloqueado → reativar ou cadastrar mesmo RA;
10. [ ] Relatório PDF exportado da tela de gráficos.

---

## Apêndice C — Gerar HTML/PDF deste documento

```bash
node documentação/gerar-como-funciona-pdf.js
```

Abre `COMO-FUNCIONA.html` (raiz do projeto ou `documentação/COMO-FUNCIONA.html`) no navegador para estudo ou **Ctrl+P → Salvar como PDF**.

---

*Documento gerado para apoio ao desenvolvimento e à defesa do TCC do projeto UniCheck.*
