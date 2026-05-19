-- Data da primeira publicação da correção (não muda em UPDATE).
-- Usada para permitir substituição só no mesmo dia civil da correção.

IF COL_LENGTH(N'dbo.Correcoes_Prova_Omr', N'criado_em') IS NULL
BEGIN
    ALTER TABLE dbo.Correcoes_Prova_Omr ADD criado_em DATETIME NULL;
END
GO

UPDATE dbo.Correcoes_Prova_Omr
SET criado_em = atualizado_em
WHERE criado_em IS NULL;
GO

IF COL_LENGTH(N'dbo.Correcoes_Prova_Omr', N'criado_em') IS NOT NULL
BEGIN
    ALTER TABLE dbo.Correcoes_Prova_Omr ALTER COLUMN criado_em DATETIME NOT NULL;
END
GO
