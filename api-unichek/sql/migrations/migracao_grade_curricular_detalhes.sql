IF OBJECT_ID(N'dbo.Grade_Curricular_Config', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Grade_Curricular_Config (
        id_turma INT NOT NULL PRIMARY KEY,
        nome_grade NVARCHAR(150) NULL,
        periodicidade VARCHAR(20) NOT NULL CONSTRAINT DF_GradeCurricularConfig_Periodicidade DEFAULT ('semestre'),
        atualizado_em DATETIME NOT NULL CONSTRAINT DF_GradeCurricularConfig_Atualizado DEFAULT (GETDATE()),
        CONSTRAINT FK_GradeCurricularConfig_Turmas FOREIGN KEY (id_turma) REFERENCES dbo.Turmas(id) ON DELETE CASCADE
    );
END
GO

IF OBJECT_ID(N'dbo.Grade_Curricular_Conteudos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Grade_Curricular_Conteudos (
        id_turma INT NOT NULL,
        id_materia INT NOT NULL,
        conteudo_semestre NVARCHAR(MAX) NULL,
        conteudo_bimestre_1 NVARCHAR(MAX) NULL,
        conteudo_bimestre_2 NVARCHAR(MAX) NULL,
        atualizado_em DATETIME NOT NULL CONSTRAINT DF_GradeCurricularConteudos_Atualizado DEFAULT (GETDATE()),
        CONSTRAINT PK_GradeCurricularConteudos PRIMARY KEY (id_turma, id_materia),
        CONSTRAINT FK_GradeCurricularConteudos_Turmas FOREIGN KEY (id_turma) REFERENCES dbo.Turmas(id) ON DELETE CASCADE,
        CONSTRAINT FK_GradeCurricularConteudos_Materias FOREIGN KEY (id_materia) REFERENCES dbo.Materias(id) ON DELETE CASCADE
    );
END
GO
