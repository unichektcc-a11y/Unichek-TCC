-- =============================================================================
-- Tabela: dbo.Questoes_Banco  (nome exato — não é "Questoues_Banco")
-- Banco de questões por matéria; professores alimentam com o tempo.
-- Pré-requisitos: dbo.Materias, dbo.Usuarios (e de preferência Provas já migradas).
-- No servidor: execute este arquivo no SSMS, ou na pasta api-unichek:
--   npm run migrate-banco-questoes
-- =============================================================================

IF OBJECT_ID(N'dbo.Questoes_Banco', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Questoes_Banco](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [id_materia] [int] NOT NULL,
        [id_professor_criador] [int] NOT NULL,
        [enunciado] [nvarchar](1000) NOT NULL,
        [opcao_a] [nvarchar](500) NOT NULL,
        [opcao_b] [nvarchar](500) NOT NULL,
        [opcao_c] [nvarchar](500) NOT NULL,
        [opcao_d] [nvarchar](500) NOT NULL,
        [opcao_e] [nvarchar](500) NOT NULL,
        [alternativa_correta] [char](1) NOT NULL,
        [dt_criacao] [datetime] NOT NULL DEFAULT (GETDATE()),
        CONSTRAINT [PK_Questoes_Banco] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [CK_Questoes_Banco_alt] CHECK ([alternativa_correta] IN ('A','B','C','D','E')),
        CONSTRAINT [FK_Questoes_Banco_Materia] FOREIGN KEY ([id_materia]) REFERENCES [dbo].[Materias] ([id]),
        CONSTRAINT [FK_Questoes_Banco_Professor] FOREIGN KEY ([id_professor_criador]) REFERENCES [dbo].[Usuarios] ([id])
    );
END
GO
