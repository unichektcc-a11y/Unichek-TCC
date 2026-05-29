# UNICHECK: Sistema para Elaboração e Correção de Provas Objetivas

**Trabalho de Conclusão de Curso — Versão atualizada (maio/2026)**

**Equipe:** Allan Schuster Bill · Giulia de Barros · Nicolas Morais Correa · Gustavo Oliveira · Renan Ceriotti Gesellmann  
**Orientador:** Prof. Dr. Alexandre Rodizio Bento  
**Curso:** Análise e Desenvolvimento de Sistemas — UniCesumar, Curitiba/PR

---

> Este documento consolida o TCC original (*UNICHECK vfinal*) com todas as evoluções implementadas até **maio/2026**: aplicativo móvel em produção, correção **OMR** (bolhas), painel administrativo, segurança LGPD, data da prova na capa, salvar login e demais melhorias descritas abaixo.

---

## Resumo atualizado

O UniCheck evoluiu de um protótipo web centrado em QR Code para uma **solução móvel completa** (React Native / Expo) integrada a uma **API REST** (Node.js / Express) e banco **Microsoft SQL Server**. O professor elabora provas objetivas (A–E), gera **capa OMR** e PDF no aparelho, fotografa a folha marcada pelo aluno e obtém **correção automática por visão computacional** (leitura de bolhas), com opção de **revisão manual** antes de publicar a nota. O aluno consulta correções, boletim, materiais e agenda. O administrador gerencia usuários, turmas, matérias, grade curricular, solicitações de acesso/senha e **trilha de auditoria**. Dados pessoais (nome, e-mail) são **criptografados em repouso** (AES-256-GCM); senhas usam **bcrypt**. A versão atual inclui **data da prova** configurável na criação (formato DD-MM-AAAA), **salvar login** (RA lembrado no aparelho) e confirmação ao **sair da conta**.

**Palavras-chave:** Automatização. OMR. Aplicativo móvel. Sistema de avaliação. LGPD.

---

## Abstract (atualizado)

UniCheck evolved from a QR Code web prototype into a full **mobile solution** (React Native / Expo) backed by a **REST API** (Node.js / Express) and **Microsoft SQL Server**. Faculty create multiple-choice exams, generate **OMR answer sheets** and PDFs on device, photograph marked sheets, and receive **automatic bubble-sheet recognition** with optional **manual review** before grades are published. Students access grades, report cards, materials, and calendar events. Administrators manage users, classes, subjects, curriculum grids, access/password requests, and an **audit trail**. Personal data is **encrypted at rest**; passwords use **bcrypt**. Recent UX improvements include **exam date** on the cover (DD-MM-YYYY), **remember login** (RA stored locally), and **logout confirmation**.

**Keywords:** Automation. OMR. Mobile app. Evaluation system. Data protection.

---

## 1. Evolução em relação ao documento original

| Aspecto | Versão original (TCC vfinal) | Versão atual (maio/2026) |
|--------|------------------------------|---------------------------|
| Plataforma | Aplicação web | **App móvel** (Expo) + API Node.js |
| Correção | QR Code por aluno | **OMR** — grade de bolhas A–E na capa |
| Login professor | CPF (especificação inicial) | **RA** + senha (unificado com aluno/admin) |
| Banco de dados | MySQL (referência inicial) | **SQL Server** (Somee / local) |
| Folha de resposta | QR único por aluno | **Capa OMR** com identificação manual (nome/RA) + gabarito |
| PDF | Servidor | **HTML → PDF no dispositivo** (`expo-print`) |
| Segurança | Não detalhada | **AES-GCM** (PII), **bcrypt**, auditoria admin |
| Data da prova | Data de criação | Campo **`data_prova`** escolhido pelo professor |

---

## 2. Arquitetura atual

```
┌─────────────────────┐     HTTP/JSON      ┌─────────────────────┐
│  app-unichek        │ ◄────────────────► │  api-unichek        │
│  React Native/Expo  │     porta 3000     │  Express.js         │
│  Câmera, PDF local  │                    │  OMR (sharp)        │
└─────────────────────┘                    │  capaProvaHtml.js   │
                                           └──────────┬──────────┘
                                                      │
                                           ┌──────────▼──────────┐
                                           │  SQL Server         │
                                           │  Provas, OMR, PII   │
                                           └─────────────────────┘
```

**Repositório (api-unichek reorganizado):**

- `sql/migrations/` — evolução do schema (`data_prova`, auditoria, criptografia, etc.)
- `sql/schema/` — `setup_banco.sql`
- `src/index.js` — rotas professor, aluno, login
- `src/routes/adminRoutes.js` — painel administrativo
- `src/lib/omrDemo.js` — pipeline de correção por imagem
- `src/lib/capaProvaHtml.js` — capa OMR + prova completa em HTML
- `src/services/dataProtection.js` — PII + senhas

---

## 3. Funcionalidades implementadas por perfil

### 3.1 Administrador

- Dashboard com resumo (`/admin/dashboard-resumo`)
- CRUD de usuários, turmas (grupos por semestre), matérias
- Grade curricular com conteúdos e ementa PDF
- Aprovação de solicitações de acesso e reset de senha
- **Logs de auditoria** (`Audit_Log`) — cadastros, exclusões, alterações
- Senha inicial `1234` com troca obrigatória no primeiro acesso

### 3.2 Professor

- **Criar prova** manual ou sorteio do banco de questões
- **Data da prova:** campo com máscara **DD-MM-AAAA**, hífens automáticos e **ícone de calendário** (`DateTimePicker`)
- Validação de **questões duplicadas** (mesmo enunciado/alternativas)
- Questões com **imagem** no enunciado (tamanho pequeno/médio/grande)
- **Capa OMR** e PDF completo (versão aluno / professor com gabarito)
- Layout da capa: cabeçalho → dados da prova → linhas NOME/RA → gabarito no rodapé A4
- **Correção OMR** por foto (câmera ou galeria)
- **Revisão manual** das marcações (toque nas bolhas) antes de gravar
- Banco de questões, materiais por turma, trabalhos, médias
- Tratamento de erro quando o banco SQL está sem espaço (`banco_sem_espaco`)

### 3.3 Aluno

- Visualização de correções publicadas (PDF com gabarito e figuras)
- Boletim, materiais da turma, calendário acadêmico
- Solicitação de acesso e recuperação de senha por e-mail

### 3.4 Autenticação e experiência (novidades maio/2026)

- **Salvar login:** checkbox nos três portais; o **RA fica salvo** no aparelho (`AsyncStorage`); nas próximas entradas basta a **senha**
- Link **“Trocar RA”** para usar outra conta
- **Sair da conta:** diálogo *“Deseja realmente sair da conta?”* (Cancelar / Sair)
- Senha **nunca** é armazenada localmente

---

## 4. Correção OMR (substituindo o fluxo QR Code)

1. Professor cria prova e imprime **capa com grade de bolhas** (A–E × N questões)
2. Aluno preenche nome, RA e marca as alternativas
3. Professor fotografa a folha → `POST .../corrigir-omr`
4. Backend (`omrDemo.js`): pré-processamento **sharp**, detecção da grade, escuridão por bolha
5. Comparação com gabarito em `Questoes_Prova` → nota 0–10 em `Correcoes_Prova_Omr`
6. Professor pode **corrigir manualmente** marcações incorretas (`revisao_manual`)
7. Aluno vê resultado com detalhes questão a questão

**Regra de negócio:** substituição de correção publicada apenas no **mesmo dia civil** (fuso `America/Sao_Paulo`).

---

## 5. Data da prova e PDF

- Coluna **`data_prova`** (tipo DATE) na tabela `Provas`
- Migração: `npm run migrate-provas-data-prova`
- API aceita `AAAA-MM-DD`; app exibe **DD-MM-AAAA**
- **Correção de fuso:** datas SQL DATE formatadas sem deslocar −1 dia no PDF (componentes UTC)
- Data aparece na **capa OMR** e no cabeçalho do caderno de questões

---

## 6. Segurança e LGPD

| Dado | Tratamento |
|------|------------|
| Nome, e-mail | Cifrados `enc:v1:...` (AES-256-GCM) |
| Senha | Hash **bcrypt** (12 rounds) |
| RA | Texto claro (necessário para login) |
| Código recuperação senha | Cifrado |
| Auditoria | Quem fez o quê e quando |

Chave: variável `DATA_ENCRYPTION_KEY` no `.env` do servidor.

---

## 7. Resultados e discussão (atualização)

O sistema atingiu **protótipo funcional avançado** com validação em ambiente real (turma piloto Sidnei — Estrutura de Dados, 40 alunos, credenciais em `api-unichek/data/`).

**Objetivos específicos — status:**

| Objetivo | Status |
|----------|--------|
| Arquitetura frontend/backend/banco | ✅ App Expo + API Express + SQL Server |
| Cadastro usuários, turmas, matérias | ✅ Painel admin completo |
| Criação de provas e gabaritos | ✅ Com imagens, sorteio e anti-duplicata |
| Folhas de resposta em PDF | ✅ Capa OMR (evolução do QR Code) |
| Correção por câmera | ✅ OMR + revisão manual |
| Validação prática | ✅ Piloto com professor e turma |

**Ganhos observados:**

- Redução drástica do tempo de correção por aluno (segundos vs. minutos)
- Feedback imediato ao aluno após publicação
- Rastreabilidade administrativa (auditoria)
- Conformidade parcial LGPD (PII cifrada)

**Limitações (citar na defesa):**

- OMR sensível a iluminação, enquadramento e qualidade da impressão
- API sem JWT em todas as rotas (IDs na URL — adequado a rede acadêmica controlada)
- Dependência de conectividade app ↔ servidor

---

## 8. Considerações finais (atualizadas)

O UniCheck consolidou-se como **aplicativo móvel institucional** para elaboração e correção de provas objetivas, superando o escopo inicial de folhas com QR Code individual. A adoção de **OMR** alinha o projeto à literatura de visão computacional (Menoncin, 2018) e a soluções similares (Santos et al., 2022).

As entregas de **maio/2026** — data da prova na capa, máscara de data, salvar login, confirmação de logout, reorganização da API, correção de fuso no PDF e revisão manual OMR — refinam a usabilidade para uso cotidiano em sala de aula.

**Trabalhos futuros sugeridos:**

- Módulo de **análise estatística** integrado ao notebook de Ciência de Dados
- Autenticação com **token JWT** ou sessão segura
- QR Code opcional para identificação automática do aluno na folha
- Publicação em lojas (Google Play / App Store)

Conclui-se que o projeto **atende ao propósito** de modernizar a avaliação objetiva, liberando tempo docente e acelerando o retorno de notas aos estudantes.

---

## Apêndice A — Comandos úteis

| Comando | Descrição |
|---------|-----------|
| `cd api-unichek && npm start` | Inicia a API (porta 3000) |
| `cd app-unichek && npm start` | Inicia o Expo |
| `npm run migrate-provas-data-prova` | Coluna `data_prova` |
| `npm run migrate-criptografia-dados` | Cifra PII existente |
| `npm run seed:turma-sidnei` | Turma piloto professor Sidnei |

---

## Apêndice B — Referência técnica completa

Documentação detalhada de rotas, tabelas SQL, fluxos OMR e checklist de demonstração: arquivo **`COMO-FUNCIONA.md`** na raiz do repositório UniCheck.

---

*Documento gerado automaticamente a partir do código-fonte e do TCC original. UniCheck — maio/2026.*
