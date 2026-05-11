-- UniChek — Calendário acadêmico (eventos lançados por professores por turma)
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'Agenda_Eventos')
BEGIN
    CREATE TABLE Agenda_Eventos (
        id INT IDENTITY(1,1) PRIMARY KEY,
        id_turma INT NOT NULL,
        id_professor INT NOT NULL,
        tipo NVARCHAR(30) NOT NULL,
        titulo NVARCHAR(200) NOT NULL,
        descricao NVARCHAR(500) NULL,
        data_evento DATE NOT NULL,
        hora NVARCHAR(5) NULL,
        dt_criacao DATETIME NOT NULL CONSTRAINT DF_Agenda_Eventos_dt DEFAULT (GETDATE()),
        CONSTRAINT FK_Agenda_Turma FOREIGN KEY (id_turma) REFERENCES Turmas(id),
        CONSTRAINT FK_Agenda_Professor FOREIGN KEY (id_professor) REFERENCES Usuarios(id)
    );
    CREATE INDEX IX_Agenda_Turma_Data ON Agenda_Eventos (id_turma, data_evento);
END
