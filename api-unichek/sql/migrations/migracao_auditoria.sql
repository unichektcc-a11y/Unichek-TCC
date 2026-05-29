/*
  UniCheck — log de auditoria (cadastros, movimentações e processos).
  Execute: npm run migrate-auditoria
*/
IF OBJECT_ID(N'dbo.Audit_Log', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Audit_Log (
        id INT IDENTITY(1, 1) NOT NULL,
        dt_evento DATETIME2(0) NOT NULL CONSTRAINT DF_Audit_Log_dt DEFAULT (SYSDATETIME()),
        categoria NVARCHAR(60) NOT NULL,
        acao NVARCHAR(80) NOT NULL,
        descricao NVARCHAR(500) NOT NULL,
        id_usuario_executor INT NULL,
        nome_executor NVARCHAR(200) NULL,
        tipo_executor NVARCHAR(30) NULL,
        entidade_tipo NVARCHAR(60) NULL,
        entidade_id INT NULL,
        detalhes_json NVARCHAR(MAX) NULL,
        origem NVARCHAR(40) NOT NULL CONSTRAINT DF_Audit_Log_origem DEFAULT (N'api'),
        CONSTRAINT PK_Audit_Log PRIMARY KEY CLUSTERED (id ASC)
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes WHERE name = N'IX_Audit_Log_dt' AND object_id = OBJECT_ID(N'dbo.Audit_Log')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Audit_Log_dt ON dbo.Audit_Log (dt_evento DESC);
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes WHERE name = N'IX_Audit_Log_categoria' AND object_id = OBJECT_ID(N'dbo.Audit_Log')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Audit_Log_categoria ON dbo.Audit_Log (categoria ASC, dt_evento DESC);
END
GO
