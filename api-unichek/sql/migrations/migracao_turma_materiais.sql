/* Materiais por turma (PDF, Word, etc.) — professor publica; alunos da turma visualizam/baixam. */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

IF OBJECT_ID(N'dbo.Turma_Materiais', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Turma_Materiais (
        id INT IDENTITY(1, 1) NOT NULL,
        id_turma INT NOT NULL,
        id_professor INT NOT NULL,
        id_materia INT NULL,
        titulo NVARCHAR(200) NOT NULL,
        descricao NVARCHAR(500) NULL,
        nome_arquivo NVARCHAR(260) NOT NULL,
        mime_type VARCHAR(120) NOT NULL,
        arquivo VARBINARY(MAX) NOT NULL,
        dt_publicacao DATETIME NOT NULL CONSTRAINT DF_Turma_Materiais_dt DEFAULT (GETDATE()),
        CONSTRAINT PK_Turma_Materiais PRIMARY KEY CLUSTERED (id ASC),
        CONSTRAINT FK_Turma_Materiais_Turma FOREIGN KEY (id_turma) REFERENCES dbo.Turmas (id),
        CONSTRAINT FK_Turma_Materiais_Professor FOREIGN KEY (id_professor) REFERENCES dbo.Usuarios (id),
        CONSTRAINT FK_Turma_Materiais_Materia FOREIGN KEY (id_materia) REFERENCES dbo.Materias (id)
    );
    CREATE NONCLUSTERED INDEX IX_Turma_Materiais_turma_dt
        ON dbo.Turma_Materiais (id_turma ASC, dt_publicacao DESC);
END
GO
