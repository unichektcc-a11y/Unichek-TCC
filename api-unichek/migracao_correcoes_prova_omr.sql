-- Correções registradas pela leitura OMR na capa da prova (nota + detalhes por questão).
-- Execute após migracao_provas.sql.

IF OBJECT_ID(N'dbo.Correcoes_Prova_Omr', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Correcoes_Prova_Omr](
        [id] [int] IDENTITY(1,1) NOT NULL,
        [id_prova] [int] NOT NULL,
        [id_aluno] [int] NOT NULL,
        [id_professor] [int] NOT NULL,
        [id_turma] [int] NOT NULL,
        [nota_zero_dez] [decimal](5,2) NOT NULL,
        [nota_confiavel_zero_dez] [decimal](5,2) NULL,
        [total_questoes] [int] NOT NULL,
        [acertos_total] [int] NOT NULL,
        [total_leituras_confiaveis] [int] NOT NULL DEFAULT 0,
        [detalhes_json] [nvarchar](max) NULL,
        [atualizado_em] [datetime] NOT NULL DEFAULT (GETDATE()),
        CONSTRAINT [PK_Correcoes_Prova_Omr] PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT [FK_CorrOmr_Prova] FOREIGN KEY ([id_prova]) REFERENCES [dbo].[Provas] ([id]) ON DELETE CASCADE,
        CONSTRAINT [FK_CorrOmr_Aluno] FOREIGN KEY ([id_aluno]) REFERENCES [dbo].[Usuarios] ([id]),
        CONSTRAINT [FK_CorrOmr_Professor] FOREIGN KEY ([id_professor]) REFERENCES [dbo].[Usuarios] ([id]),
        CONSTRAINT [FK_CorrOmr_Turma] FOREIGN KEY ([id_turma]) REFERENCES [dbo].[Turmas] ([id])
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes WHERE name = N'UX_Correcoes_Prova_Omr_prova_aluno' AND object_id = OBJECT_ID(N'dbo.Correcoes_Prova_Omr')
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Correcoes_Prova_Omr_prova_aluno]
    ON [dbo].[Correcoes_Prova_Omr]([id_prova] ASC, [id_aluno] ASC);
END
GO
