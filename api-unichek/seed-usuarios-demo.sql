/*
  UniCheck — reset completo (dados ligados a usuários, matérias e turmas)

  - Apaga solicitações, auditoria, grade, provas, desempenho, vínculos, matérias, turmas e usuários

  - 6 usuários staff: Allan / Renan / Gustavo × admin, professor
    RAs: 900000001–900000006, senha: 1234

  - 3 alunos: Allan, Renan, Gustavo (RAs 900000101–103), um por turma homônima, senha: 1234

  - 3 turmas; 5 matérias por turma (15 no total)

  - Cada professor ministra na turma homônima
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Audit_Log', N'U') IS NOT NULL
    DELETE FROM dbo.Audit_Log;

IF OBJECT_ID(N'dbo.SolicitacoesSenha', N'U') IS NOT NULL
    DELETE FROM dbo.SolicitacoesSenha;

IF OBJECT_ID(N'dbo.SolicitacoesAcesso', N'U') IS NOT NULL
    DELETE FROM dbo.SolicitacoesAcesso;

IF OBJECT_ID(N'dbo.Grade_Curricular_Conteudos', N'U') IS NOT NULL
    DELETE FROM dbo.Grade_Curricular_Conteudos;

IF OBJECT_ID(N'dbo.Grade_Curricular_Config', N'U') IS NOT NULL
    DELETE FROM dbo.Grade_Curricular_Config;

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

/* Alunos — um por turma (Allan, Renan, Gustavo) */
INSERT INTO dbo.Usuarios (nome, ra, senha, tipo, id_turma, email) VALUES
    (N'Allan (aluno)',   '900000101', '1234', 'aluno', NULL, N'allan.aluno@demo.unicheck'),
    (N'Renan (aluno)',   '900000102', '1234', 'aluno', NULL, N'renan.aluno@demo.unicheck'),
    (N'Gustavo (aluno)', '900000103', '1234', 'aluno', NULL, N'gustavo.aluno@demo.unicheck');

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

UPDATE dbo.Usuarios SET id_turma = @t1 WHERE ra = '900000101';
UPDATE dbo.Usuarios SET id_turma = @t2 WHERE ra = '900000102';
UPDATE dbo.Usuarios SET id_turma = @t3 WHERE ra = '900000103';

/* Grade curricular — professor pode criar prova aleatória na matéria da turma */
INSERT INTO dbo.Grade_Curricular_Config (id_turma, nome_grade, periodicidade) VALUES
    (@t1, N'Grade Turma Allan', N'semestre'),
    (@t2, N'Grade Turma Renan', N'semestre'),
    (@t3, N'Grade Turma Gustavo', N'semestre');

IF COL_LENGTH(N'dbo.Grade_Curricular_Conteudos', N'id_professor') IS NOT NULL
BEGIN
    INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, id_professor, conteudo_semestre)
    SELECT @t1, m.id, @pAllan, N'Conteúdo programático — ' + m.nome_materia
    FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Allan - %';

    INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, id_professor, conteudo_semestre)
    SELECT @t2, m.id, @pRenan, N'Conteúdo programático — ' + m.nome_materia
    FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Renan - %';

    INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, id_professor, conteudo_semestre)
    SELECT @t3, m.id, @pGust, N'Conteúdo programático — ' + m.nome_materia
    FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Gustavo - %';
END
ELSE
BEGIN
    INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, conteudo_semestre)
    SELECT @t1, m.id, N'Conteúdo programático — ' + m.nome_materia
    FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Allan - %';

    INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, conteudo_semestre)
    SELECT @t2, m.id, N'Conteúdo programático — ' + m.nome_materia
    FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Renan - %';

    INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, conteudo_semestre)
    SELECT @t3, m.id, N'Conteúdo programático — ' + m.nome_materia
    FROM dbo.Materias m WHERE m.nome_materia LIKE N'Turma Gustavo - %';
END

COMMIT TRANSACTION;
