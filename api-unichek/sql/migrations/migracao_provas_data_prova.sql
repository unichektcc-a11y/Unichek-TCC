-- Data da prova (dia da avaliação), distinta de dt_criacao (cadastro no sistema).
IF COL_LENGTH(N'dbo.Provas', N'data_prova') IS NULL
BEGIN
    ALTER TABLE dbo.Provas ADD data_prova DATE NULL;
END
GO

UPDATE dbo.Provas
SET data_prova = CAST(dt_criacao AS DATE)
WHERE data_prova IS NULL AND dt_criacao IS NOT NULL;
GO
