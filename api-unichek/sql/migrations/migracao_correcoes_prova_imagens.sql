-- Foto do cartão-resposta guardada com a correção OMR (PDF do aluno).
-- Execute após migracao_correcoes_prova_omr.sql.

IF COL_LENGTH(N'dbo.Correcoes_Prova_Omr', N'foto_omr_imagem') IS NULL
BEGIN
    ALTER TABLE dbo.Correcoes_Prova_Omr ADD foto_omr_imagem NVARCHAR(MAX) NULL;
END
GO
