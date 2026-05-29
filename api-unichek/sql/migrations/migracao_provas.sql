-- Execute no SQL Server da base UniCheck (Somee/local) antes de usar criação de provas pelo app.
-- Ordem: Provas primeiro (Questoes_Prova referencia Provas).

IF OBJECT_ID(N'dbo.Provas', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Provas](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [titulo] [nvarchar](200) NOT NULL,
        [id_professor] [int] NOT NULL,
        [id_materia] [int] NOT NULL,
        [id_turma] [int] NOT NULL,
        [dt_criacao] [datetime] NOT NULL DEFAULT (GETDATE()),
        CONSTRAINT [PK_Provas] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [FK_Provas_Professor] FOREIGN KEY ([id_professor]) REFERENCES [dbo].[Usuarios] ([id]),
        CONSTRAINT [FK_Provas_Materia] FOREIGN KEY ([id_materia]) REFERENCES [dbo].[Materias] ([id]),
        CONSTRAINT [FK_Provas_Turma] FOREIGN KEY ([id_turma]) REFERENCES [dbo].[Turmas] ([id])
    );
END
GO

IF OBJECT_ID(N'dbo.Questoes_Prova', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Questoes_Prova](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [id_prova] [int] NOT NULL,
        [ordem] [int] NOT NULL,
        [enunciado] [nvarchar](1000) NOT NULL,
        [opcao_a] [nvarchar](500) NOT NULL,
        [opcao_b] [nvarchar](500) NOT NULL,
        [opcao_c] [nvarchar](500) NOT NULL,
        [opcao_d] [nvarchar](500) NOT NULL,
        [opcao_e] [nvarchar](500) NOT NULL,
        [alternativa_correta] [char](1) NOT NULL,
        CONSTRAINT [PK_Questoes_Prova] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [CK_Questoes_alt] CHECK ([alternativa_correta] IN ('A','B','C','D','E')),
        CONSTRAINT [FK_Questoes_Prova_Prova] FOREIGN KEY ([id_prova]) REFERENCES [dbo].[Provas] ([id]) ON DELETE CASCADE
    );
END
GO
