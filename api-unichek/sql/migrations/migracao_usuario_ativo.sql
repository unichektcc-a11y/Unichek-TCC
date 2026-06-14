-- Usuários inativos: soft-disable em vez de exclusão imediata.
-- Execute: npm run migrate-usuario-ativo

IF COL_LENGTH(N'dbo.Usuarios', N'ativo') IS NULL
BEGIN
    ALTER TABLE dbo.Usuarios ADD ativo BIT NOT NULL
        CONSTRAINT DF_Usuarios_ativo DEFAULT (1) WITH VALUES;
END
