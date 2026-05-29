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

-- Evita INSERT sem valor quando a API ou scripts não informarem criado_em.
IF COL_LENGTH(N'dbo.Correcoes_Prova_Omr', N'criado_em') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.default_constraints dc
       INNER JOIN sys.columns c ON c.default_object_id = dc.object_id
       WHERE dc.parent_object_id = OBJECT_ID(N'dbo.Correcoes_Prova_Omr')
         AND c.name = N'criado_em'
   )
BEGIN
    ALTER TABLE dbo.Correcoes_Prova_Omr
    ADD CONSTRAINT DF_CorrecoesProvaOmr_CriadoEm DEFAULT (GETDATE()) FOR criado_em;
END
GO
