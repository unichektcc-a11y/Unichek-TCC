/*
  UniChek — Schema das funcionalidades usadas pelo app/API (além do núcleo do setup_banco.sql).

  No SSMS: USE [SeuBanco];  (ex.: Unichek) antes de executar, se a conexão não estiver no banco certo.

  Pré-requisitos no mesmo banco:
    dbo.Usuarios, dbo.Turmas, dbo.Materias, dbo.Professor_Turmas,
    dbo.Materia_Turmas, dbo.Materia_Professores (e demais tabelas base do seu script inicial).

  Execução:
    - SSMS: selecione o banco (USE ...) e rode o arquivo inteiro; ou
    - Pasta api-unichek: npm run migrate-schema-app

  Idempotente: pode rodar várias vezes.
*/

SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

/* -------------------------------------------------------------------------- */
/* Provas + questões da prova                                                 */
/* -------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Provas', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Provas](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [titulo] [nvarchar](200) NOT NULL,
        [id_professor] [int] NOT NULL,
        [id_materia] [int] NOT NULL,
        [id_turma] [int] NOT NULL,
        [dt_criacao] [datetime] NOT NULL CONSTRAINT [DF_Provas_dt] DEFAULT (GETDATE()),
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

/* Legado: provas antigas sem colunas de texto das alternativas */
IF OBJECT_ID(N'dbo.Questoes_Prova', N'U') IS NOT NULL AND COL_LENGTH('dbo.Questoes_Prova', 'opcao_a') IS NULL
BEGIN
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_a] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_b] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_c] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_d] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_e] [nvarchar](500) NULL;
    UPDATE [dbo].[Questoes_Prova]
    SET [opcao_a] = N'(sem texto registrado)', [opcao_b] = N'(sem texto registrado)',
        [opcao_c] = N'(sem texto registrado)', [opcao_d] = N'(sem texto registrado)',
        [opcao_e] = N'(sem texto registrado)'
    WHERE [opcao_a] IS NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_a] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_b] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_c] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_d] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_e] [nvarchar](500) NOT NULL;
END
GO

/* -------------------------------------------------------------------------- */
/* Banco de questões                                                          */
/* -------------------------------------------------------------------------- */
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
        [dt_criacao] [datetime] NOT NULL CONSTRAINT [DF_Questoes_Banco_dt] DEFAULT (GETDATE()),
        CONSTRAINT [PK_Questoes_Banco] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [CK_Questoes_Banco_alt] CHECK ([alternativa_correta] IN ('A','B','C','D','E')),
        CONSTRAINT [FK_Questoes_Banco_Materia] FOREIGN KEY ([id_materia]) REFERENCES [dbo].[Materias] ([id]),
        CONSTRAINT [FK_Questoes_Banco_Professor] FOREIGN KEY ([id_professor_criador]) REFERENCES [dbo].[Usuarios] ([id])
    );
END
GO

/* -------------------------------------------------------------------------- */
/* Calendário acadêmico                                                       */
/* -------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Agenda_Eventos', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Agenda_Eventos](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [id_turma] [int] NOT NULL,
        [id_professor] [int] NOT NULL,
        [tipo] [nvarchar](30) NOT NULL,
        [titulo] [nvarchar](200) NOT NULL,
        [descricao] [nvarchar](500) NULL,
        [data_evento] [date] NOT NULL,
        [hora] [nvarchar](5) NULL,
        [dt_criacao] [datetime] NOT NULL CONSTRAINT [DF_Agenda_Eventos_dt] DEFAULT (GETDATE()),
        CONSTRAINT [PK_Agenda_Eventos] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [FK_Agenda_Turma] FOREIGN KEY ([id_turma]) REFERENCES [dbo].[Turmas] ([id]),
        CONSTRAINT [FK_Agenda_Professor] FOREIGN KEY ([id_professor]) REFERENCES [dbo].[Usuarios] ([id])
    );
    CREATE NONCLUSTERED INDEX [IX_Agenda_Turma_Data] ON [dbo].[Agenda_Eventos] ([id_turma], [data_evento]);
END
GO

/* Atividades online (opcional): colunas em Agenda_Eventos + resultado       */
IF COL_LENGTH('dbo.Agenda_Eventos', 'eh_online') IS NULL
BEGIN
    ALTER TABLE [dbo].[Agenda_Eventos] ADD [eh_online] [bit] NOT NULL
        CONSTRAINT [DF_Agenda_Eventos_eh_online] DEFAULT (0);
END
GO

IF COL_LENGTH('dbo.Agenda_Eventos', 'id_prova') IS NULL
BEGIN
    ALTER TABLE [dbo].[Agenda_Eventos] ADD [id_prova] [int] NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE [name] = N'FK_Agenda_Eventos_ProvaOnline' AND [parent_object_id] = OBJECT_ID(N'dbo.Agenda_Eventos')
)
BEGIN
    ALTER TABLE [dbo].[Agenda_Eventos]
    ADD CONSTRAINT [FK_Agenda_Eventos_ProvaOnline] FOREIGN KEY ([id_prova]) REFERENCES [dbo].[Provas] ([id]);
END
GO

IF OBJECT_ID(N'dbo.Agenda_Atividade_Resultado', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Agenda_Atividade_Resultado](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [id_evento] [int] NOT NULL,
        [id_aluno] [int] NOT NULL,
        [nota] [decimal](5,2) NOT NULL,
        [qtd_acertos] [int] NOT NULL,
        [qtd_questoes] [int] NOT NULL,
        [dt_conclusao] [datetime] NOT NULL CONSTRAINT [DF_Agenda_Atividade_Resultado_dt] DEFAULT (GETDATE()),
        CONSTRAINT [PK_Agenda_Atividade_Resultado] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [FK_AAR_Evento] FOREIGN KEY ([id_evento]) REFERENCES [dbo].[Agenda_Eventos] ([id]) ON DELETE CASCADE,
        CONSTRAINT [FK_AAR_Aluno] FOREIGN KEY ([id_aluno]) REFERENCES [dbo].[Usuarios] ([id]),
        CONSTRAINT [UQ_AAR_evento_aluno] UNIQUE ([id_evento], [id_aluno]),
        CONSTRAINT [CK_AAR_nota] CHECK ([nota] >= 0 AND [nota] <= 10)
    );
    CREATE NONCLUSTERED INDEX [IX_AAR_aluno] ON [dbo].[Agenda_Atividade_Resultado] ([id_aluno]);
END
GO

/* -------------------------------------------------------------------------- */
/* Imagem opcional nas questões (banco + prova)                               */
/* -------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Questoes_Banco', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Questoes_Banco', 'imagem') IS NULL
        ALTER TABLE [dbo].[Questoes_Banco] ADD [imagem] [nvarchar](MAX) NULL;
    IF COL_LENGTH('dbo.Questoes_Banco', 'imagem_altura') IS NULL
        ALTER TABLE [dbo].[Questoes_Banco] ADD [imagem_altura] [nvarchar](20) NULL;
END
GO

IF OBJECT_ID(N'dbo.Questoes_Prova', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Questoes_Prova', 'imagem') IS NULL
        ALTER TABLE [dbo].[Questoes_Prova] ADD [imagem] [nvarchar](MAX) NULL;
    IF COL_LENGTH('dbo.Questoes_Prova', 'imagem_altura') IS NULL
        ALTER TABLE [dbo].[Questoes_Prova] ADD [imagem_altura] [nvarchar](20) NULL;
END
GO

/* -------------------------------------------------------------------------- */
/* Materiais por turma (PDF, Word, etc.)                                      */
/* -------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Turma_Materiais', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Turma_Materiais](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [id_turma] [int] NOT NULL,
        [id_professor] [int] NOT NULL,
        [id_materia] [int] NULL,
        [titulo] [nvarchar](200) NOT NULL,
        [descricao] [nvarchar](500) NULL,
        [nome_arquivo] [nvarchar](260) NOT NULL,
        [mime_type] [varchar](120) NOT NULL,
        [arquivo] [varbinary](max) NOT NULL,
        [dt_publicacao] [datetime] NOT NULL CONSTRAINT [DF_Turma_Materiais_dt] DEFAULT (GETDATE()),
        CONSTRAINT [PK_Turma_Materiais] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [FK_Turma_Materiais_Turma] FOREIGN KEY ([id_turma]) REFERENCES [dbo].[Turmas] ([id]),
        CONSTRAINT [FK_Turma_Materiais_Professor] FOREIGN KEY ([id_professor]) REFERENCES [dbo].[Usuarios] ([id]),
        CONSTRAINT [FK_Turma_Materiais_Materia] FOREIGN KEY ([id_materia]) REFERENCES [dbo].[Materias] ([id])
    );
    CREATE NONCLUSTERED INDEX [IX_Turma_Materiais_turma_dt]
        ON [dbo].[Turma_Materiais] ([id_turma] ASC, [dt_publicacao] DESC);
END
GO
