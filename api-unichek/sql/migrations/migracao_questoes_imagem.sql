-- =============================================================================
-- Adiciona suporte a imagens nas questões (banco e provas).
-- Colunas:
--   imagem         NVARCHAR(MAX)  base64 da imagem (data URL ou só base64)
--   imagem_altura  NVARCHAR(20)   preset de altura: 'pequena' | 'media' | 'grande'
-- Limite recomendado de payload base64: ~1 MB por imagem.
-- Execute este script no SQL Server da base UniCheck (SSMS) antes de usar
-- imagens em questões. Idempotente: pode rodar várias vezes sem problemas.
-- =============================================================================

IF OBJECT_ID(N'dbo.Questoes_Banco', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Questoes_Banco', 'imagem') IS NULL
    BEGIN
        ALTER TABLE [dbo].[Questoes_Banco] ADD [imagem] [nvarchar](MAX) NULL;
    END
    IF COL_LENGTH('dbo.Questoes_Banco', 'imagem_altura') IS NULL
    BEGIN
        ALTER TABLE [dbo].[Questoes_Banco] ADD [imagem_altura] [nvarchar](20) NULL;
    END
END
GO

IF OBJECT_ID(N'dbo.Questoes_Prova', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Questoes_Prova', 'imagem') IS NULL
    BEGIN
        ALTER TABLE [dbo].[Questoes_Prova] ADD [imagem] [nvarchar](MAX) NULL;
    END
    IF COL_LENGTH('dbo.Questoes_Prova', 'imagem_altura') IS NULL
    BEGIN
        ALTER TABLE [dbo].[Questoes_Prova] ADD [imagem_altura] [nvarchar](20) NULL;
    END
END
GO
