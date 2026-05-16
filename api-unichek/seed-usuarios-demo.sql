/*
  UniCheck — reset completo (dados ligados a usuários, matérias e turmas)

  - Apaga provas, desempenho, vínculos, todas as Materias e Turmas, todos os Usuarios

  - 6 usuários staff: Allan / Renan / Gustavo × admin, professor
    RAs: 900000001–900000006, senha: 1234

  - 15 alunos (5 por turma), RAs 900000101–105 (Turma Allan), 900000111–115 (Renan), 900000121–125 (Gustavo)
    senha: 1234

  - 3 turmas; 5 matérias por turma (15 no total)

  - Cada professor ministra na turma homônima
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Correcoes_Prova_Omr', N'U') IS NOT NULL
    DELETE FROM dbo.Correcoes_Prova_Omr;

IF OBJECT_ID(N'dbo.Turma_Materiais', N'U') IS NOT NULL
    DELETE FROM dbo.Turma_Materiais;

IF OBJECT_ID(N'dbo.Questoes_Prova', N'U') IS NOT NULL
    DELETE FROM dbo.Questoes_Prova;

IF OBJECT_ID(N'dbo.Provas', N'U') IS NOT NULL
    DELETE FROM dbo.Provas;

IF OBJECT_ID(N'dbo.Questoes_Banco', N'U') IS NOT NULL
    DELETE FROM dbo.Questoes_Banco;

IF OBJECT_ID(N'dbo.Agenda_Eventos', N'U') IS NOT NULL
    DELETE FROM dbo.Agenda_Eventos;

IF OBJECT_ID(N'dbo.Fato_Desempenho', N'U') IS NOT NULL
    DELETE FROM dbo.Fato_Desempenho;

IF OBJECT_ID(N'dbo.Aluno_Materias', N'U') IS NOT NULL
    DELETE FROM dbo.Aluno_Materias;

IF OBJECT_ID(N'dbo.Materia_Professores', N'U') IS NOT NULL
    DELETE FROM dbo.Materia_Professores;

IF OBJECT_ID(N'dbo.Materia_Turmas', N'U') IS NOT NULL
    DELETE FROM dbo.Materia_Turmas;

IF OBJECT_ID(N'dbo.Professor_Turmas', N'U') IS NOT NULL
    DELETE FROM dbo.Professor_Turmas;

IF OBJECT_ID(N'dbo.Materias', N'U') IS NOT NULL
    DELETE FROM dbo.Materias;

IF OBJECT_ID(N'dbo.Usuarios', N'U') IS NOT NULL
    DELETE FROM dbo.Usuarios;

IF OBJECT_ID(N'dbo.Turmas', N'U') IS NOT NULL
    DELETE FROM dbo.Turmas;

/* Staff */
INSERT INTO dbo.Usuarios (nome, ra, senha, tipo, id_turma, email) VALUES
    (N'Allan (admin)',      '900000001', '1234', 'admin',     NULL, N'allan.admin@demo.unicheck'),
    (N'Renan (admin)',      '900000002', '1234', 'admin',     NULL, N'renan.admin@demo.unicheck'),
    (N'Gustavo (admin)',    '900000003', '1234', 'admin',     NULL, N'gustavo.admin@demo.unicheck'),
    (N'Allan (professor)',  '900000004', '1234', 'professor', NULL, N'allan.prof@demo.unicheck'),
    (N'Renan (professor)',  '900000005', '1234', 'professor', NULL, N'renan.prof@demo.unicheck'),
    (N'Gustavo (professor)','900000006', '1234', 'professor', NULL, N'gustavo.prof@demo.unicheck');

/* Alunos — Turma Allan */
INSERT INTO dbo.Usuarios (nome, ra, senha, tipo, id_turma, email) VALUES
    (N'Aluno Allan 01 — Maria Souza',   '900000101', '1234', 'aluno', NULL, N'maria.allan01@demo.unicheck'),
    (N'Aluno Allan 02 — Pedro Lima',   '900000102', '1234', 'aluno', NULL, N'pedro.allan02@demo.unicheck'),
    (N'Aluno Allan 03 — Ana Costa',    '900000103', '1234', 'aluno', NULL, N'ana.allan03@demo.unicheck'),
    (N'Aluno Allan 04 — Lucas Reis',   '900000104', '1234', 'aluno', NULL, N'lucas.allan04@demo.unicheck'),
    (N'Aluno Allan 05 — Julia Prado',   '900000105', '1234', 'aluno', NULL, N'julia.allan05@demo.unicheck');

/* Alunos — Turma Renan */
INSERT INTO dbo.Usuarios (nome, ra, senha, tipo, id_turma, email) VALUES
    (N'Aluno Renan 01 — Bruno Silva',   '900000111', '1234', 'aluno', NULL, N'bruno.renan01@demo.unicheck'),
    (N'Aluno Renan 02 — Carla Dias',    '900000112', '1234', 'aluno', NULL, N'carla.renan02@demo.unicheck'),
    (N'Aluno Renan 03 — Eduardo Nunes', '900000113', '1234', 'aluno', NULL, N'edu.renan03@demo.unicheck'),
    (N'Aluno Renan 04 — Fernanda Rocha','900000114', '1234', 'aluno', NULL, N'fernanda.renan04@demo.unicheck'),
    (N'Aluno Renan 05 — Gustavo Dias',   '900000115', '1234', 'aluno', NULL, N'gustavo.renan05@demo.unicheck');

/* Alunos — Turma Gustavo */
INSERT INTO dbo.Usuarios (nome, ra, senha, tipo, id_turma, email) VALUES
    (N'Aluno Gustavo 01 — Helena Melo',  '900000121', '1234', 'aluno', NULL, N'helena.gust01@demo.unicheck'),
    (N'Aluno Gustavo 02 — Igor Santos',  '900000122', '1234', 'aluno', NULL, N'igor.gust02@demo.unicheck'),
    (N'Aluno Gustavo 03 — Juliana Pires','900000123', '1234', 'aluno', NULL, N'ju.gust03@demo.unicheck'),
    (N'Aluno Gustavo 04 — Kevin Alves',  '900000124', '1234', 'aluno', NULL, N'kevin.gust04@demo.unicheck'),
    (N'Aluno Gustavo 05 — Larissa Fogaça','900000125', '1234', 'aluno', NULL, N'lari.gust05@demo.unicheck');

DECLARE @pAllan INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000004');
DECLARE @pRenan INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000005');
DECLARE @pGust   INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000006');

DECLARE @t1 INT, @t2 INT, @t3 INT;

INSERT INTO dbo.Turmas (nome_turma, periodo) VALUES (N'Turma Allan', N'2026.1');
SET @t1 = CAST(SCOPE_IDENTITY() AS INT);

INSERT INTO dbo.Turmas (nome_turma, periodo) VALUES (N'Turma Renan', N'2026.1');
SET @t2 = CAST(SCOPE_IDENTITY() AS INT);

INSERT INTO dbo.Turmas (nome_turma, periodo) VALUES (N'Turma Gustavo', N'2026.1');
SET @t3 = CAST(SCOPE_IDENTITY() AS INT);

INSERT INTO dbo.Materias (nome_materia) VALUES
    (N'Turma Allan - Portugues'), (N'Turma Allan - Matematica'), (N'Turma Allan - Historia'), (N'Turma Allan - Ciencias'), (N'Turma Allan - Ingles'),
    (N'Turma Renan - Portugues'), (N'Turma Renan - Matematica'), (N'Turma Renan - Historia'), (N'Turma Renan - Ciencias'), (N'Turma Renan - Ingles'),
    (N'Turma Gustavo - Portugues'), (N'Turma Gustavo - Matematica'), (N'Turma Gustavo - Historia'), (N'Turma Gustavo - Ciencias'), (N'Turma Gustavo - Ingles');

INSERT INTO dbo.Materia_Turmas (id_materia, id_turma)
SELECT m.id, @t1 FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Allan - %';

INSERT INTO dbo.Materia_Turmas (id_materia, id_turma)
SELECT m.id, @t2 FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Renan - %';

INSERT INTO dbo.Materia_Turmas (id_materia, id_turma)
SELECT m.id, @t3 FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Gustavo - %';

INSERT INTO dbo.Materia_Professores (id_materia, id_professor)
SELECT m.id, @pAllan FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Allan - %';

INSERT INTO dbo.Materia_Professores (id_materia, id_professor)
SELECT m.id, @pRenan FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Renan - %';

INSERT INTO dbo.Materia_Professores (id_materia, id_professor)
SELECT m.id, @pGust FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Gustavo - %';

INSERT INTO dbo.Professor_Turmas (id_usuario, id_turma) VALUES (@pAllan, @t1);
INSERT INTO dbo.Professor_Turmas (id_usuario, id_turma) VALUES (@pRenan, @t2);
INSERT INTO dbo.Professor_Turmas (id_usuario, id_turma) VALUES (@pGust, @t3);

UPDATE dbo.Usuarios SET id_turma = @t1 WHERE ra IN ('900000101','900000102','900000103','900000104','900000105');
UPDATE dbo.Usuarios SET id_turma = @t2 WHERE ra IN ('900000111','900000112','900000113','900000114','900000115');
UPDATE dbo.Usuarios SET id_turma = @t3 WHERE ra IN ('900000121','900000122','900000123','900000124','900000125');

COMMIT TRANSACTION;
