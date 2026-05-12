/*

  UniCheck — reset completo (dados ligados a usuários, matérias e turmas)

  - Apaga provas, desempenho, vínculos, todas as Materias e Turmas, todos os Usuarios

  - Insere 9 usuários (Allan / Renan / Gustavo × admin, professor, aluno)

    RAs: 900000001–900000009 (só dígitos), senha: 1234 (todas as contas)

  - 3 turmas; 5 matérias por turma (15 no total)

  - Allan professor → turma Allan + 5 matérias; Renan → turma Renan; Gustavo → turma Gustavo

  - Cada aluno Allan/Renan/Gustavo fica em id_turma da turma homônima

*/

SET NOCOUNT ON;

SET XACT_ABORT ON;



BEGIN TRANSACTION;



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



INSERT INTO dbo.Usuarios (nome, ra, senha, tipo, id_turma, email) VALUES

    ('Allan (admin)',     '900000001', '1234', 'admin',     NULL, 'allan.admin@demo.unicheck'),

    ('Renan (admin)',     '900000002', '1234', 'admin',     NULL, 'renan.admin@demo.unicheck'),

    ('Gustavo (admin)',   '900000003', '1234', 'admin',     NULL, 'gustavo.admin@demo.unicheck'),

    ('Allan (professor)', '900000004', '1234', 'professor', NULL, 'allan.prof@demo.unicheck'),

    ('Renan (professor)', '900000005', '1234', 'professor', NULL, 'renan.prof@demo.unicheck'),

    ('Gustavo (professor)','900000006', '1234', 'professor', NULL, 'gustavo.prof@demo.unicheck'),

    ('Allan (aluno)',     '900000007', '1234', 'aluno',     NULL, 'allan.aluno@demo.unicheck'),

    ('Renan (aluno)',     '900000008', '1234', 'aluno',     NULL, 'renan.aluno@demo.unicheck'),

    ('Gustavo (aluno)',   '900000009', '1234', 'aluno',     NULL, 'gustavo.aluno@demo.unicheck');



DECLARE @pAllan INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000004');

DECLARE @pRenan INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000005');

DECLARE @pGust INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000006');

DECLARE @aAllan INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000007');

DECLARE @aRenan INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000008');

DECLARE @aGust INT = (SELECT id FROM dbo.Usuarios WHERE ra = '900000009');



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



UPDATE dbo.Usuarios SET id_turma = @t1 WHERE id = @aAllan;

UPDATE dbo.Usuarios SET id_turma = @t2 WHERE id = @aRenan;

UPDATE dbo.Usuarios SET id_turma = @t3 WHERE id = @aGust;



COMMIT TRANSACTION;
