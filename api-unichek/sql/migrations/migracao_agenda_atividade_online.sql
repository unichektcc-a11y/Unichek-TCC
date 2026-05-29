/*
  UniChek — Atividades online (calendário + notas no app)
  Pré-requisitos no banco: tabelas dbo.Agenda_Eventos e dbo.Provas já existentes.

  Como executar:
  1) SQL Server (SSMS / Somee): selecione o banco correto (ex.: unicheckdb ou Unichek) e rode o script (F5).
  2) Node (pasta api-unichek): npm run migrate-agenda-online
*/

SET NOCOUNT ON;

IF COL_LENGTH('dbo.Agenda_Eventos', 'eh_online') IS NULL
BEGIN
    ALTER TABLE dbo.Agenda_Eventos ADD eh_online BIT NOT NULL CONSTRAINT DF_Agenda_Eventos_eh_online DEFAULT (0);
END
GO

IF COL_LENGTH('dbo.Agenda_Eventos', 'id_prova') IS NULL
BEGIN
    ALTER TABLE dbo.Agenda_Eventos ADD id_prova INT NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = N'FK_Agenda_Eventos_ProvaOnline' AND parent_object_id = OBJECT_ID(N'dbo.Agenda_Eventos')
)
BEGIN
    ALTER TABLE dbo.Agenda_Eventos
    ADD CONSTRAINT FK_Agenda_Eventos_ProvaOnline FOREIGN KEY (id_prova) REFERENCES dbo.Provas (id);
END
GO

IF OBJECT_ID(N'dbo.Agenda_Atividade_Resultado', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Agenda_Atividade_Resultado (
        id INT IDENTITY(1,1) NOT NULL,
        id_evento INT NOT NULL,
        id_aluno INT NOT NULL,
        nota DECIMAL(5,2) NOT NULL,
        qtd_acertos INT NOT NULL,
        qtd_questoes INT NOT NULL,
        dt_conclusao DATETIME NOT NULL CONSTRAINT DF_Agenda_Atividade_Resultado_dt DEFAULT (GETDATE()),
        CONSTRAINT PK_Agenda_Atividade_Resultado PRIMARY KEY CLUSTERED (id ASC),
        CONSTRAINT FK_AAR_Evento FOREIGN KEY (id_evento) REFERENCES dbo.Agenda_Eventos (id) ON DELETE CASCADE,
        CONSTRAINT FK_AAR_Aluno FOREIGN KEY (id_aluno) REFERENCES dbo.Usuarios (id),
        CONSTRAINT UQ_AAR_evento_aluno UNIQUE (id_evento, id_aluno),
        CONSTRAINT CK_AAR_nota CHECK (nota >= 0 AND nota <= 10)
    );
    CREATE INDEX IX_AAR_aluno ON dbo.Agenda_Atividade_Resultado (id_aluno);
END
GO
