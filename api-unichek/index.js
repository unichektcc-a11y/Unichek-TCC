const express = require('express');
const sql = require('mssql');
const cors = require('cors');


const app = express();
app.use(express.json());
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type'] }));

const dbConfig = {
    user: 'Allan22612_SQLLogin_1', 
    password: 'vezwlsvhvv', // Clique em "COPY TO CLIPBOARD" lá no site do Somee e cole a senha aqui
    server: 'unichekdb.mssql.somee.com', 
    database: 'unichekdb', 
    options: { 
        encrypt: false, // O Somee gratuito geralmente prefere false aqui
        trustServerCertificate: true 
    }
};

// ==========================================
//           ROTAS DE TURMAS
// ==========================================

app.get('/admin/turmas', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query("SELECT id, nome_turma, periodo FROM Turmas ORDER BY nome_turma ASC");
        res.json({ success: true, lista: result.recordset });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/turmas', async (req, res) => {
    const { nome_turma, periodo, semestres } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        const total = parseInt(semestres) || 1;
        for (let i = 1; i <= total; i++) {
            const nomeFinal = total > 1 ? `${nome_turma} - ${i}° Período` : nome_turma;
            await pool.request()
                .input('nome', sql.VarChar, nomeFinal)
                .input('periodo', sql.VarChar, periodo)
                .query("INSERT INTO Turmas (nome_turma, periodo) VALUES (@nome, @periodo)");
        }
        res.json({ success: true, message: "Turmas geradas com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/turmas/GRUPO/editar', async (req, res) => {
    const { nomeAntigo, nome_turma, semestres, periodo, periodoAntigo } = req.body; 
    try {
        let pool = await sql.connect(dbConfig);
        
        await pool.request()
            .input('antigoBusca', sql.VarChar, `${nomeAntigo}%`)
            .input('antigoPuro', sql.VarChar, nomeAntigo)
            .input('novoNome', sql.VarChar, nome_turma)
            .input('novoPer', sql.VarChar, periodo)
            .input('velhoPer', sql.VarChar, periodoAntigo || periodo) 
            .query(`
                UPDATE Turmas 
                SET nome_turma = REPLACE(nome_turma, @antigoPuro, @novoNome),
                    periodo = @novoPer
                WHERE nome_turma LIKE @antigoBusca AND periodo = @velhoPer
            `);

        const atuais = await pool.request()
            .input('base', sql.VarChar, `${nome_turma}%`)
            .input('per', sql.VarChar, periodo)
            .query("SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per ORDER BY id ASC");

        const qtdAtual = atuais.recordset.length;
        const novaQtd = parseInt(semestres);

        if (novaQtd > qtdAtual) {
            for (let i = qtdAtual + 1; i <= novaQtd; i++) {
                const nomeComPeriodo = `${nome_turma} - ${i}° Período`;
                await pool.request()
                    .input('n', sql.VarChar, nomeComPeriodo)
                    .input('p', sql.VarChar, periodo)
                    .query("INSERT INTO Turmas (nome_turma, periodo) VALUES (@n, @p)");
            }
        } else if (novaQtd < qtdAtual) {
            const IDsParaRemover = atuais.recordset.slice(novaQtd).map(t => t.id);
            if (IDsParaRemover.length > 0) {
                await pool.request().query(`UPDATE Usuarios SET id_turma = NULL WHERE id_turma IN (${IDsParaRemover.join(',')})`);
                await pool.request().query(`DELETE FROM Professor_Turmas WHERE id_turma IN (${IDsParaRemover.join(',')})`);
                await pool.request().query(`DELETE FROM Turmas WHERE id IN (${IDsParaRemover.join(',')})`);
            }
        }
        res.json({ success: true, message: "Grupo de turmas atualizado com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/turmas/GRUPO/deletar', async (req, res) => {
    const { nomeBase, periodo } = req.body; 
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query(`
                UPDATE Usuarios SET id_turma = NULL 
                WHERE id_turma IN (SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per)
            `);

        await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query(`
                DELETE FROM Professor_Turmas 
                WHERE id_turma IN (SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per)
            `);

        await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query("DELETE FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per");
        
        res.json({ success: true, message: "Classe removida com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/turmas/:id', async (req, res) => {
    const { id } = req.params;
    const { nome_turma, periodo } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request()
            .input('id', sql.Int, id)
            .input('nome', sql.VarChar, nome_turma)
            .input('periodo', sql.VarChar, periodo)
            .query("UPDATE Turmas SET nome_turma = @nome, periodo = @periodo WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.delete('/admin/turmas/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().input('id', sql.Int, id).query("UPDATE Usuarios SET id_turma = NULL WHERE id_turma = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Professor_Turmas WHERE id_turma = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Turmas WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
//           ROTAS DE USUÁRIOS
// ==========================================

app.get('/admin/usuarios', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query(`
            SELECT 
                u.id, u.nome, u.ra, u.email, u.senha, u.tipo, u.id_turma,
                t.nome_turma as nome_turma_aluno, 
                t.periodo as turno_aluno
            FROM Usuarios u 
            LEFT JOIN Turmas t ON u.id_turma = t.id
            ORDER BY u.tipo ASC, u.nome ASC
        `);

        let listaRaw = result.recordset;

        const listaProcessada = await Promise.all(listaRaw.map(async (u) => {
            if (u.tipo === 'professor') {
                let resTurmas = await pool.request()
                    .input('userId', sql.Int, u.id)
                    .query("SELECT id_turma FROM Professor_Turmas WHERE id_usuario = @userId");
                
                const ids = resTurmas.recordset.map(r => r.id_turma);
                return {
                    ...u,
                    turmas_ids: ids,
                    nome_turma: ids.length > 0 ? `Gestor de ${ids.length} turmas` : 'Sem Turmas',
                    turno_usuario: '-'
                };
            } else {
                return {
                    ...u,
                    turmas_ids: [],
                    nome_turma: u.nome_turma_aluno || 'Sem Vínculo',
                    turno_usuario: u.turno_aluno || '-'
                };
            }
        }));
        res.json({ success: true, lista: listaProcessada });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/cadastrar', async (req, res) => {
    const { nome, ra, email, senha, tipo, id_turma, turmas_professor } = req.body;

    try {
        let pool = await sql.connect(dbConfig);
        let transaction = new sql.Transaction(pool);
        await transaction.begin();

        try {
            const request = new sql.Request(transaction);

            // 1. Insere o usuário oficial
            let result = await request
                .input('nome', sql.VarChar, nome)
                .input('ra', sql.VarChar, ra)
                .input('email', sql.VarChar, email)
                .input('senha', sql.VarChar, senha)
                .input('tipo', sql.VarChar, tipo)
                .input('id_turma', sql.Int, tipo === 'aluno' ? id_turma : null)
                .query("INSERT INTO Usuarios (nome, ra, email, senha, tipo, id_turma) OUTPUT INSERTED.id VALUES (@nome, @ra, @email, @senha, @tipo, @id_turma)");
            
            const userId = result.recordset[0].id;

            // 2. DELETA A SOLICITAÇÃO (Para sumir da lista amarela)
            await new sql.Request(transaction)
                .input('ra_solicita', sql.VarChar, ra)
                .query("DELETE FROM SolicitacoesAcesso WHERE ra = @ra_solicita");

            // 3. Vínculo de professores (opcional)
            if (tipo === 'professor' && Array.isArray(turmas_professor)) {
                for (let tId of turmas_professor) {
                    await new sql.Request(transaction)
                        .input('u', sql.Int, userId)
                        .input('t', sql.Int, tId)
                        .query("INSERT INTO Professor_Turmas (id_usuario, id_turma) VALUES (@u, @t)");
                }
            }

            await transaction.commit();
            res.json({ success: true });

        } catch (e) {
            await transaction.rollback();
            throw e;
        }
    } catch (err) {
        console.error("Erro no cadastro:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

app.put('/admin/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    const { nome, ra, email, tipo, id_turma, senha, turmas_professor } = req.body;
    
    try {
        // ESSA LINHA RESOLVE O ERRO: Ela define o pool conectando ao banco
        let pool = await sql.connect(dbConfig); 
        
        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        
        try {
            const request = new sql.Request(transaction);
            
            // Query dinâmica para a senha: Se vir senha, atualiza. Se não vir, mantém a atual.
            await request
                .input('id', sql.Int, id)
                .input('nome', sql.VarChar, nome)
                .input('ra', sql.VarChar, ra)
                .input('email', sql.VarChar, email)
                .input('tipo', sql.VarChar, tipo)
                .input('id_turma', sql.Int, tipo === 'aluno' ? id_turma : null)
                .input('senha', sql.VarChar, senha || null) 
                .query(`
                    UPDATE Usuarios 
                    SET nome=@nome, 
                        ra=@ra, 
                        email=@email, 
                        tipo=@tipo, 
                        id_turma=@id_turma,
                        senha = ISNULL(@senha, senha)
                    WHERE id=@id
                `);

            // Se for professor, atualiza os vínculos de turmas
            if (tipo === 'professor') {
                await new sql.Request(transaction)
                    .input('u', sql.Int, id)
                    .query("DELETE FROM Professor_Turmas WHERE id_usuario = @u");
                
                if (Array.isArray(turmas_professor)) {
                    for (let tId of turmas_professor) {
                        await new sql.Request(transaction)
                            .input('u', sql.Int, id)
                            .input('t', sql.Int, tId)
                            .query("INSERT INTO Professor_Turmas (id_usuario, id_turma) VALUES (@u, @t)");
                    }
                }
            }
            
            await transaction.commit();
            res.json({ success: true, message: "Usuário atualizado!" });
        } catch (e) { 
            await transaction.rollback(); 
            throw e; 
        }
    } catch (err) { 
        console.error("Erro no PUT usuarios:", err);
        res.status(500).json({ success: false, message: err.message }); 
    }
});

app.delete('/admin/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Professor_Turmas WHERE id_usuario = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Usuarios WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
//             ROTA DE LOGIN
// ==========================================

app.post('/login', async (req, res) => {
    const { ra, senha, tipo } = req.body;

    try {
        let pool = await sql.connect(dbConfig);
        const result = await pool.request()
            .input('ra', sql.VarChar, ra)
            .input('senha', sql.VarChar, senha)
            .input('tipo', sql.VarChar, tipo)
            // AQUI ESTÁ O SEGREDO: Usamos LOWER() para comparar tudo em minúsculo
            .query("SELECT * FROM Usuarios WHERE ra = @ra AND senha = @senha AND LOWER(tipo) = LOWER(@tipo)");

        if (result.recordset.length > 0) {
            res.json({ success: true, user: result.recordset[0] });
        } else {
            res.json({ success: false, message: "Dados incorretos" });
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});
// ==========================================
//           ROTAS DE MATÉRIAS (V2)
// ==========================================

app.get('/admin/materias', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        
        // Passo 1: Busca todas as matérias
        let resMat = await pool.request().query("SELECT id, nome_materia FROM Materias ORDER BY nome_materia ASC");
        let materias = resMat.recordset;

        // Passo 2: Busca todos os vínculos de Turmas
        let resTurmas = await pool.request().query(`
            SELECT mt.id_materia, t.id, t.nome_turma, t.periodo 
            FROM Materia_Turmas mt
            JOIN Turmas t ON mt.id_turma = t.id
        `);
        
        // Passo 3: Busca todos os vínculos de Professores
        let resProfs = await pool.request().query(`
            SELECT mp.id_materia, u.id, u.nome 
            FROM Materia_Professores mp
            JOIN Usuarios u ON mp.id_professor = u.id
        `);

        // Passo 4: O JavaScript junta tudo de forma limpa
        let listaProcessada = materias.map(m => {
            let minhasTurmas = resTurmas.recordset.filter(t => t.id_materia === m.id);
            let meusProfs = resProfs.recordset.filter(p => p.id_materia === m.id);

            return {
                id: m.id,
                nome_materia: m.nome_materia,
                turmas_nomes: minhasTurmas.map(t => t.nome_turma).join(', '),
                professores_nomes: meusProfs.map(p => p.nome).join(', '),
                turmas_ids: minhasTurmas.map(t => t.id),
                professores_ids: meusProfs.map(p => p.id)
            };
        });

        res.json({ success: true, lista: listaProcessada });
    } catch (err) { 
        console.error("Erro ao listar matérias:", err);
        res.status(500).json({ success: false, message: err.message }); 
    }
});

app.post('/admin/materias/v2', async (req, res) => {
    const { nome_materia, professores, turmas } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            let resMat = await new sql.Request(transaction)
                .input('nome', sql.VarChar, nome_materia)
                .query("INSERT INTO Materias (nome_materia) OUTPUT INSERTED.id VALUES (@nome)");
            const materiaId = resMat.recordset[0].id;

            if (professores && professores.length > 0) {
                for (let profId of professores) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, materiaId)
                        .input('p', sql.Int, profId)
                        .query("INSERT INTO Materia_Professores (id_materia, id_professor) VALUES (@m, @p)");
                }
            }
            if (turmas && turmas.length > 0) {
                for (let turmaId of turmas) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, materiaId)
                        .input('t', sql.Int, turmaId)
                        .query("INSERT INTO Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)");
                }
            }
            await transaction.commit();
            res.json({ success: true, message: "Grade criada com sucesso!" });
        } catch (e) { await transaction.rollback(); throw e; }
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/materias/v2/:id', async (req, res) => {
    const { id } = req.params;
    const { nome_materia, professores, turmas } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            await new sql.Request(transaction)
                .input('id', sql.Int, id)
                .input('nome', sql.VarChar, nome_materia)
                .query("UPDATE Materias SET nome_materia = @nome WHERE id = @id");

            await new sql.Request(transaction).input('id', sql.Int, id).query("DELETE FROM Materia_Professores WHERE id_materia = @id");
            await new sql.Request(transaction).input('id', sql.Int, id).query("DELETE FROM Materia_Turmas WHERE id_materia = @id");

            if (professores && professores.length > 0) {
                for (let profId of professores) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, id)
                        .input('p', sql.Int, profId)
                        .query("INSERT INTO Materia_Professores (id_materia, id_professor) VALUES (@m, @p)");
                }
            }
            if (turmas && turmas.length > 0) {
                for (let turmaId of turmas) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, id)
                        .input('t', sql.Int, turmaId)
                        .query("INSERT INTO Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)");
                }
            }
            await transaction.commit();
            res.json({ success: true, message: "Grade atualizada com sucesso!" });
        } catch (e) { await transaction.rollback(); throw e; }
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.delete('/admin/materias/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Materia_Professores WHERE id_materia = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Materia_Turmas WHERE id_materia = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Materias WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
//      ROTAS DE SOLICITAÇÕES (ACESSO/SENHA)
// ==========================================

app.post('/solicitar-acesso', async (req, res) => {
    const { nome, ra, email, tipo } = req.body;
    try {
        let pool = await sql.connect(dbConfig); // Conecta primeiro!
        await pool.request()
            .input('nome', sql.VarChar, nome)
            .input('ra', sql.VarChar, ra)
            .input('email', sql.VarChar, email)
            .input('tipo', sql.VarChar, tipo)
            .query(`
                INSERT INTO SolicitacoesAcesso (nome, ra, email, tipo, status)
                VALUES (@nome, @ra, @email, @tipo, 'Pendente')
            `);
        res.status(201).json({ success: true });
    } catch (error) {
        console.error("Erro ao solicitar:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/solicitar-senha', async (req, res) => {
    const { ra } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        let userCheck = await pool.request().input('ra', sql.VarChar, ra).query("SELECT id FROM Usuarios WHERE ra = @ra");
        
        if (userCheck.recordset.length > 0) {
            await pool.request().input('ra', sql.VarChar, ra).query("INSERT INTO SolicitacoesSenha (ra_usuario) VALUES (@ra)");
            res.json({ success: true, message: "Solicitação enviada ao Admin!" });
        } else {
            res.json({ success: false, message: "RA não encontrado no sistema." });
        }
    } catch (err) { res.status(500).json({ success: false }); }
});

app.get('/admin/pendencias', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        // Buscamos ignorando maiúsculas/minúsculas no status
        const acessos = await pool.request().query("SELECT * FROM SolicitacoesAcesso WHERE status = 'Pendente' OR status = 'pendente'");
        
        const senhas = await pool.request().query(`
            SELECT s.id, s.ra_usuario, u.nome, s.data_pedido 
            FROM SolicitacoesSenha s 
            JOIN Usuarios u ON s.ra_usuario = u.ra 
            WHERE s.status = 'Pendente' OR s.status = 'pendente'
        `);

        res.json({ 
            success: true, 
            novosAcessos: acessos.recordset || [], 
            resetsSenha: senhas.recordset || [] 
        });
    } catch (err) {
        console.error("Erro ao buscar pendências:", err);
        res.status(500).json({ success: false, message: "Erro interno no servidor" });
    }
});

app.post('/admin/aprovar-acesso', async (req, res) => {
    const { id, nome, ra, email, tipo } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request()
            .input('nome', sql.VarChar, nome)
            .input('ra', sql.VarChar, ra)
            .input('email', sql.VarChar, email)
            .input('senha', sql.VarChar, '123456') 
            .input('tipo', sql.VarChar, tipo)
            .query("INSERT INTO Usuarios (nome, ra, email, senha, tipo) VALUES (@nome, @ra, @email, @senha, @tipo)");
        
        await pool.request().input('id', sql.Int, id).query("UPDATE SolicitacoesAcesso SET status = 'aprovado' WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

const PORT = 3000;
app.listen(PORT, '0.0.0.0', () => { console.log(`🚀 Servidor UniCheck ativo na porta ${PORT}`); });


//===============================================================================
//              ROTAS DE ALUNOS
//===============================================================================

