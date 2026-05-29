-- Adiciona texto das alternativas A–E às questões (execute se sua tabela Questoes_Prova foi criada antes desta mudança).

IF COL_LENGTH('dbo.Questoes_Prova', 'opcao_a') IS NULL
BEGIN
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_a] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_b] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_c] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_d] [nvarchar](500) NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ADD [opcao_e] [nvarchar](500) NULL;

    UPDATE [dbo].[Questoes_Prova]
    SET [opcao_a] = N'(sem texto registrado)',
        [opcao_b] = N'(sem texto registrado)',
        [opcao_c] = N'(sem texto registrado)',
        [opcao_d] = N'(sem texto registrado)',
        [opcao_e] = N'(sem texto registrado)'
    WHERE [opcao_a] IS NULL;

    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_a] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_b] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_c] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_d] [nvarchar](500) NOT NULL;
    ALTER TABLE [dbo].[Questoes_Prova] ALTER COLUMN [opcao_e] [nvarchar](500) NOT NULL;
END
GO
