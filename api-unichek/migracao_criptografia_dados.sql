-- Amplia colunas para ciphertext AES (nome, e-mail, códigos).
-- Execute antes de: npm run migrate-criptografia-dados

IF COL_LENGTH(N'dbo.Usuarios', N'nome') IS NOT NULL
BEGIN
    ALTER TABLE dbo.Usuarios ALTER COLUMN nome NVARCHAR(500) NOT NULL;
END
GO

IF COL_LENGTH(N'dbo.Usuarios', N'email') IS NOT NULL
BEGIN
    ALTER TABLE dbo.Usuarios ALTER COLUMN email NVARCHAR(500) NULL;
END
GO

IF COL_LENGTH(N'dbo.Usuarios', N'senha') IS NOT NULL
BEGIN
    ALTER TABLE dbo.Usuarios ALTER COLUMN senha VARCHAR(255) NOT NULL;
END
GO

IF OBJECT_ID(N'dbo.SolicitacoesAcesso', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.SolicitacoesAcesso', N'nome') IS NOT NULL
        ALTER TABLE dbo.SolicitacoesAcesso ALTER COLUMN nome NVARCHAR(500) NULL;
    IF COL_LENGTH(N'dbo.SolicitacoesAcesso', N'email') IS NOT NULL
        ALTER TABLE dbo.SolicitacoesAcesso ALTER COLUMN email NVARCHAR(500) NULL;
END
GO

IF OBJECT_ID(N'dbo.SolicitacoesSenha', N'U') IS NOT NULL
    AND COL_LENGTH(N'dbo.SolicitacoesSenha', N'codigo_verificacao') IS NOT NULL
BEGIN
    ALTER TABLE dbo.SolicitacoesSenha ALTER COLUMN codigo_verificacao VARCHAR(128) NULL;
END
GO
