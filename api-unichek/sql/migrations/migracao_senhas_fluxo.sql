/*
  UniCheck — fluxo de senha padrão, primeiro login e recuperação com e-mail.
  Aplicável em bases já existentes (Somee / Azure / local).

  - Usuarios.precisa_alterar_senha: 1 = deve escolher nova senha no próximo login válido.
  - SolicitacoesSenha: confirmação de e-mail antes de listar pedido para o admin.
*/

IF COL_LENGTH('dbo.Usuarios', 'precisa_alterar_senha') IS NULL
BEGIN
    ALTER TABLE dbo.Usuarios ADD precisa_alterar_senha BIT NOT NULL
        CONSTRAINT DF_Usuarios_precisa_alterar_senha DEFAULT (0);
END
GO

IF COL_LENGTH('dbo.SolicitacoesSenha', 'email_confirmado') IS NULL
BEGIN
    ALTER TABLE dbo.SolicitacoesSenha ADD email_confirmado BIT NOT NULL
        CONSTRAINT DF_SolicitacoesSenha_email_confirmado DEFAULT (0);
END
GO

IF COL_LENGTH('dbo.SolicitacoesSenha', 'codigo_verificacao') IS NULL
BEGIN
    ALTER TABLE dbo.SolicitacoesSenha ADD codigo_verificacao VARCHAR(12) NULL;
END
GO

IF COL_LENGTH('dbo.SolicitacoesSenha', 'codigo_expira') IS NULL
BEGIN
    ALTER TABLE dbo.SolicitacoesSenha ADD codigo_expira DATETIME NULL;
END
GO

/* Pedidos antigos (sem código) continuam visíveis para o admin */
UPDATE dbo.SolicitacoesSenha
SET email_confirmado = 1
WHERE codigo_verificacao IS NULL
  AND (status = 'pendente' OR status = 'Pendente');
GO
