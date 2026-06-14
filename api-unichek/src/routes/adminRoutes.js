/**
 * Rotas REST do painel administrativo.
 * Montagem: registerAdminRoutes(app, deps) — prefixo /admin
 */
const adminService = require('../services/adminService');

function respostaOk(res, data = {}, status = 200) {
    return res.status(status).json({ success: true, ...data });
}

function respostaErro(res, err, padrao = 'Erro interno no servidor.') {
    const status = err.statusHttp || 500;
    const message = err.message || padrao;
    if (status >= 500) console.error('[UniCheck admin]', err);
    return res.status(status).json({
        success: false,
        message,
        codigo: err.codigo || undefined,
    });
}

async function garantirTabelasGradeCurricular(pool) {
    await pool.request().query(`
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

        IF OBJECT_ID(N'dbo.Grade_Curricular_Conteudos', N'U') IS NULL
        BEGIN
            CREATE TABLE dbo.Grade_Curricular_Conteudos (
                id_turma INT NOT NULL,
                id_materia INT NOT NULL,
                conteudo_semestre NVARCHAR(MAX) NULL,
                conteudo_bimestre_1 NVARCHAR(MAX) NULL,
                conteudo_bimestre_2 NVARCHAR(MAX) NULL,
                id_professor INT NULL,
                ementa_pdf VARBINARY(MAX) NULL,
                ementa_pdf_nome NVARCHAR(260) NULL,
                ementa_pdf_mime VARCHAR(120) NULL,
                atualizado_em DATETIME NOT NULL CONSTRAINT DF_GradeCurricularConteudos_Atualizado DEFAULT (GETDATE()),
                CONSTRAINT PK_GradeCurricularConteudos PRIMARY KEY (id_turma, id_materia),
                CONSTRAINT FK_GradeCurricularConteudos_Turmas FOREIGN KEY (id_turma) REFERENCES dbo.Turmas(id) ON DELETE CASCADE,
                CONSTRAINT FK_GradeCurricularConteudos_Materias FOREIGN KEY (id_materia) REFERENCES dbo.Materias(id) ON DELETE CASCADE,
                CONSTRAINT FK_GradeCurricularConteudos_Professor FOREIGN KEY (id_professor) REFERENCES dbo.Usuarios(id)
            );
        END

        IF OBJECT_ID(N'dbo.Grade_Curricular_Conteudos', N'U') IS NOT NULL
           AND COL_LENGTH(N'dbo.Grade_Curricular_Conteudos', N'id_professor') IS NULL
        BEGIN
            ALTER TABLE dbo.Grade_Curricular_Conteudos ADD id_professor INT NULL;
        END

        IF OBJECT_ID(N'dbo.Grade_Curricular_Conteudos', N'U') IS NOT NULL
           AND COL_LENGTH(N'dbo.Grade_Curricular_Conteudos', N'ementa_pdf') IS NULL
        BEGIN
            ALTER TABLE dbo.Grade_Curricular_Conteudos ADD ementa_pdf VARBINARY(MAX) NULL;
            ALTER TABLE dbo.Grade_Curricular_Conteudos ADD ementa_pdf_nome NVARCHAR(260) NULL;
            ALTER TABLE dbo.Grade_Curricular_Conteudos ADD ementa_pdf_mime VARCHAR(120) NULL;
        END
    `);
}

function registerAdminRoutes(app, deps) {
    const { sql, dbConfig, registrarAuditoria, contextoExecutor, SENHA_PADRAO, dp } = deps;

    async function poolConnect() {
        return sql.connect(dbConfig);
    }

    async function queryOpcional(request, query) {
        try {
            return await request.query(query);
        } catch (e) {
            if (/invalid object name|invalid column name/i.test(e.message || '')) return null;
            throw e;
        }
    }

    async function limparDependenciasUsuario(transaction, id, ra) {
        const baseReq = () => new sql.Request(transaction).input('id', sql.Int, id);
        if (ra) {
            await queryOpcional(
                new sql.Request(transaction).input('ra', sql.VarChar, ra),
                'DELETE FROM dbo.SolicitacoesSenha WHERE ra_usuario = @ra',
            );
            await queryOpcional(
                new sql.Request(transaction).input('ra', sql.VarChar, ra),
                'DELETE FROM dbo.SolicitacoesAcesso WHERE ra = @ra',
            );
        }
        await queryOpcional(
            baseReq(),
            `DELETE FROM dbo.Correcoes_Prova_Omr
             WHERE id_professor = @id OR id_aluno = @id
                OR id_prova IN (SELECT id FROM dbo.Provas WHERE id_professor = @id)`,
        );
        await queryOpcional(
            baseReq(),
            `DELETE aar
             FROM dbo.Agenda_Atividade_Respostas aar
             INNER JOIN dbo.Agenda_Eventos e ON e.id = aar.id_evento
             WHERE aar.id_aluno = @id OR e.id_professor = @id
                OR e.id_prova IN (SELECT id FROM dbo.Provas WHERE id_professor = @id)`,
        );
        await queryOpcional(
            baseReq(),
            `DELETE FROM dbo.Agenda_Eventos
             WHERE id_professor = @id
                OR id_prova IN (SELECT id FROM dbo.Provas WHERE id_professor = @id)`,
        );
        await queryOpcional(baseReq(), 'DELETE FROM dbo.Turma_Materiais WHERE id_professor = @id');
        await queryOpcional(baseReq(), 'DELETE FROM dbo.Trabalhos_Notas WHERE id_professor = @id OR id_aluno = @id');
        await queryOpcional(baseReq(), 'DELETE FROM dbo.Materia_Professores WHERE id_professor = @id');
        await queryOpcional(baseReq(), 'DELETE FROM dbo.Professor_Turmas WHERE id_usuario = @id');
        await queryOpcional(baseReq(), 'DELETE FROM dbo.Questoes_Banco WHERE id_professor_criador = @id');
        await queryOpcional(baseReq(), 'DELETE FROM dbo.Provas WHERE id_professor = @id');
    }

    // —— Usuários (CRUD unificado) ——
    app.get('/admin/usuarios', async (req, res) => {
        try {
            const pool = await poolConnect();
            const lista = await adminService.listarUsuarios(pool, deps);
            respostaOk(res, { lista });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    const handlerCriarUsuario = async (req, res) => {
        try {
            const payload = adminService.normalizarPayloadUsuario(req.body);
            const pool = await poolConnect();
            const { userId, payload: p, reativado } = await adminService.criarUsuario(pool, deps, payload);

            void registrarAuditoria(pool, {
                categoria: 'usuario',
                acao: reativado ? 'reativacao' : 'cadastro',
                descricao: reativado
                    ? `Usuário reativado: ${p.nome} (RA ${p.ra}, perfil ${p.tipo})`
                    : `Usuário cadastrado: ${p.nome} (RA ${p.ra}, perfil ${p.tipo})`,
                entidade_tipo: 'usuario',
                entidade_id: userId,
                detalhes: {
                    email: p.email,
                    id_turma: p.id_turma,
                    turmas_professor: p.turmas_professor,
                    origem_solicitacao: p.id_solicitacao_acesso,
                    reativado: !!reativado,
                },
                ...contextoExecutor(req),
            });

            respostaOk(res, {
                message: reativado
                    ? 'Usuário reativado com sucesso. Senha inicial: 1234 (troca obrigatória no 1º login).'
                    : 'Usuário cadastrado com sucesso.',
                reativado: !!reativado,
                usuario: {
                    id: userId,
                    nome: p.nome,
                    ra: p.ra,
                    email: p.email,
                    tipo: p.tipo,
                    id_turma: p.id_turma,
                    turmas_ids: p.turmas_professor,
                },
            }, 201);
        } catch (err) {
            respostaErro(res, err);
        }
    };

    app.post('/admin/usuarios', handlerCriarUsuario);
    app.post('/admin/cadastrar', handlerCriarUsuario);

    app.put('/admin/usuarios/:id', async (req, res) => {
        const userId = parseInt(req.params.id, 10);
        if (!Number.isFinite(userId)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        try {
            const payload = adminService.normalizarPayloadUsuario(req.body);
            const pool = await poolConnect();
            const antes = await pool
                .request()
                .input('id', sql.Int, userId)
                .query('SELECT ra, tipo, id_turma FROM Usuarios WHERE id = @id');
            const rowAntes = antes.recordset[0] || {};

            const { payload: p, senhaAlterada } = await adminService.atualizarUsuario(pool, deps, userId, payload);

            void registrarAuditoria(pool, {
                categoria: 'usuario',
                acao: 'atualizacao',
                descricao: `Usuário atualizado: ${p.nome} (RA ${p.ra}, perfil ${p.tipo})`,
                entidade_tipo: 'usuario',
                entidade_id: userId,
                detalhes: {
                    email: p.email,
                    id_turma: p.id_turma,
                    turmas_professor: p.turmas_professor,
                    senha_alterada: senhaAlterada,
                    ra_anterior: rowAntes.ra,
                    tipo_anterior: rowAntes.tipo,
                },
                ...contextoExecutor(req),
            });

            respostaOk(res, { message: 'Usuário atualizado.' });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.post('/admin/usuarios/:id/reativar', async (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        try {
            const pool = await poolConnect();
            const info = await adminService.reativarUsuarioPorId(pool, deps, id);
            void registrarAuditoria(pool, {
                categoria: 'usuario',
                acao: 'reativacao',
                descricao: `Usuário reativado: ${info.nome} (RA ${info.ra}, perfil ${info.tipo})`,
                entidade_tipo: 'usuario',
                entidade_id: id,
                ...contextoExecutor(req),
            });
            respostaOk(res, {
                message: `Usuário reativado. Senha inicial: ${SENHA_PADRAO} (troca obrigatória no 1º login).`,
            });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.post('/admin/usuarios/:id/inativar', async (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        try {
            const pool = await poolConnect();
            const row = await pool.request().input('id', sql.Int, id).query('SELECT nome, ra, tipo FROM Usuarios WHERE id = @id');
            if (!row.recordset.length) {
                return res.status(404).json({ success: false, message: 'Usuário não encontrado.' });
            }
            const u = row.recordset[0];
            await adminService.inativarUsuario(pool, deps, id);
            void registrarAuditoria(pool, {
                categoria: 'usuario',
                acao: 'inativacao',
                descricao: `Usuário inativado: ${u.nome} (RA ${u.ra}, perfil ${u.tipo})`,
                entidade_tipo: 'usuario',
                entidade_id: id,
                ...contextoExecutor(req),
            });
            respostaOk(res, { message: 'Usuário inativado.' });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.delete('/admin/usuarios/:id', async (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        try {
            const pool = await poolConnect();
            const temAtivo = await deps.usuariosTemAtivo(pool);
            const colAtivo = temAtivo ? ', ativo' : '';
            const row = await pool.request().input('id', sql.Int, id).query(`SELECT ra${colAtivo} FROM Usuarios WHERE id = @id`);
            if (!row.recordset.length) {
                return res.status(404).json({ success: false, message: 'Usuário não encontrado.' });
            }
            const reg = row.recordset[0];
            if (temAtivo && reg.ativo !== false && reg.ativo !== 0) {
                return res.status(400).json({
                    success: false,
                    codigo: 'usuario_ativo',
                    message: 'Inative o usuário antes de excluí-lo permanentemente.',
                });
            }
            const transaction = new sql.Transaction(pool);
            await transaction.begin();
            try {
                await limparDependenciasUsuario(transaction, id, row.recordset[0]?.ra || null);
                await new sql.Request(transaction).input('id', sql.Int, id).query('DELETE FROM Usuarios WHERE id = @id');
                await transaction.commit();
            } catch (e) {
                await transaction.rollback();
                throw e;
            }
            void registrarAuditoria(pool, {
                categoria: 'usuario',
                acao: 'exclusao',
                descricao: `Usuário removido (id ${id})`,
                entidade_tipo: 'usuario',
                entidade_id: id,
                ...contextoExecutor(req),
            });
            respostaOk(res, { message: 'Usuário removido.' });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    // —— Solicitações de acesso ——
    app.get('/admin/pendencias', async (req, res) => {
        try {
            const pool = await poolConnect();
            const pendencias = await adminService.listarPendencias(pool, deps);
            respostaOk(res, {
                pendencias: {
                    acesso: pendencias.acesso,
                    senha: pendencias.senha,
                },
                novosAcessos: pendencias.novosAcessos,
                resetsSenha: pendencias.resetsSenha,
            });
        } catch (err) {
            respostaErro(res, err, 'Erro ao buscar pendências.');
        }
    });

    app.post('/admin/solicitacoes-acesso/:id/rejeitar', async (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        try {
            const pool = await poolConnect();
            const row = await pool.request().input('id', sql.Int, id).query(`
                SELECT id, nome, ra, email, tipo FROM SolicitacoesAcesso
                WHERE id = @id AND LOWER(status) = 'pendente'
            `);
            if (!row.recordset.length) {
                return res.status(404).json({ success: false, message: 'Solicitação não encontrada ou já tratada.' });
            }
            const sol = dp.descriptografarSolicitacaoAcesso(row.recordset[0]);
            await pool
                .request()
                .input('id', sql.Int, id)
                .query("UPDATE SolicitacoesAcesso SET status = 'rejeitado' WHERE id = @id");
            void registrarAuditoria(pool, {
                categoria: 'solicitacao',
                acao: 'acesso_rejeitado',
                descricao: `Acesso negado: ${sol.nome} (RA ${sol.ra})`,
                entidade_tipo: 'solicitacao_acesso',
                entidade_id: id,
                detalhes: { email: sol.email, tipo: sol.tipo },
                ...contextoExecutor(req),
            });
            respostaOk(res, { message: 'Solicitação de acesso rejeitada.' });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.post('/admin/solicitacoes-acesso/:id/aprovar', async (req, res) => {
        try {
            const pool = await poolConnect();
            const { userId, payload: p } = await adminService.aprovarSolicitacaoAcesso(
                pool,
                deps,
                req.params.id,
                req.body,
            );

            void registrarAuditoria(pool, {
                categoria: 'solicitacao',
                acao: 'acesso_aprovado',
                descricao: `Acesso aprovado: ${p.nome} (RA ${p.ra}, perfil ${p.tipo})`,
                entidade_tipo: 'solicitacao_acesso',
                entidade_id: parseInt(req.params.id, 10),
                detalhes: { usuario_id: userId, email: p.email },
                ...contextoExecutor(req),
            });

            respostaOk(res, {
                message: `Acesso aprovado. Senha inicial: ${SENHA_PADRAO} (troca obrigatória no 1º login).`,
                usuario: {
                    id: userId,
                    nome: p.nome,
                    ra: p.ra,
                    tipo: p.tipo,
                },
            });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.post('/admin/aprovar-acesso', async (req, res) => {
        const id = req.body?.id ?? req.body?.id_solicitacao_acesso;
        if (id == null) {
            return res.status(400).json({
                success: false,
                message: 'Informe o id da solicitação. Prefira POST /admin/solicitacoes-acesso/:id/aprovar',
            });
        }
        try {
            const pool = await poolConnect();
            const { userId, payload: p } = await adminService.aprovarSolicitacaoAcesso(pool, deps, id, req.body);
            void registrarAuditoria(pool, {
                categoria: 'solicitacao',
                acao: 'acesso_aprovado',
                descricao: `Acesso aprovado: ${p.nome} (RA ${p.ra})`,
                entidade_tipo: 'solicitacao_acesso',
                entidade_id: Number(id),
                ...contextoExecutor(req),
            });
            respostaOk(res, {
                message: 'Acesso aprovado.',
                usuario: { id: userId, nome: p.nome, ra: p.ra, tipo: p.tipo },
            });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    // —— Matérias (sem sufixo v2) ——
    app.get('/admin/materias', async (req, res) => {
        try {
            const pool = await poolConnect();
            const lista = await adminService.listarMaterias(pool, deps);
            respostaOk(res, { lista });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    const handlerSalvarMateria = async (req, res, materiaId = null) => {
        try {
            const payload = adminService.normalizarPayloadMateria(req.body);
            const pool = await poolConnect();
            const { materiaId: id, payload: p } = await adminService.salvarMateria(pool, payload, materiaId);

            void registrarAuditoria(pool, {
                categoria: 'materia',
                acao: materiaId ? 'atualizacao' : 'criacao',
                descricao: materiaId
                    ? `Matéria atualizada: ${p.nome_materia} (id ${id})`
                    : `Matéria criada: ${p.nome_materia}`,
                entidade_tipo: 'materia',
                entidade_id: id,
                detalhes: { professores: p.professores, turmas: p.turmas },
                ...contextoExecutor(req),
            });

            respostaOk(res, {
                message: materiaId ? 'Matéria atualizada.' : 'Matéria criada.',
                materia: { id, nome_materia: p.nome_materia },
            });
        } catch (err) {
            respostaErro(res, err);
        }
    };

    app.post('/admin/materias', (req, res) => handlerSalvarMateria(req, res, null));
    app.post('/admin/materias/v2', (req, res) => handlerSalvarMateria(req, res, null));

    app.put('/admin/materias/:id', (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        return handlerSalvarMateria(req, res, id);
    });
    app.put('/admin/materias/v2/:id', (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        return handlerSalvarMateria(req, res, id);
    });

    app.delete('/admin/materias/:id', async (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(400).json({ success: false, message: 'ID inválido.' });
        }
        try {
            const pool = await poolConnect();
            const transaction = new sql.Transaction(pool);
            await transaction.begin();
            try {
                const requestMateria = () => new sql.Request(transaction).input('id', sql.Int, id);
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Grade_Curricular_Conteudos WHERE id_materia = @id');
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Trabalhos_Notas WHERE id_materia = @id');
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Materia_Professores WHERE id_materia = @id');
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Materia_Turmas WHERE id_materia = @id');
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Turma_Materiais WHERE id_materia = @id');
                await queryOpcional(
                    requestMateria(),
                    `DELETE FROM dbo.Correcoes_Prova_Omr
                     WHERE id_prova IN (SELECT id FROM dbo.Provas WHERE id_materia = @id)`,
                );
                await queryOpcional(
                    requestMateria(),
                    `DELETE aar
                     FROM dbo.Agenda_Atividade_Respostas aar
                     INNER JOIN dbo.Agenda_Eventos e ON e.id = aar.id_evento
                     WHERE e.id_prova IN (SELECT id FROM dbo.Provas WHERE id_materia = @id)`,
                );
                await queryOpcional(
                    requestMateria(),
                    `DELETE FROM dbo.Agenda_Eventos
                     WHERE id_prova IN (SELECT id FROM dbo.Provas WHERE id_materia = @id)`,
                );
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Provas WHERE id_materia = @id');
                await queryOpcional(requestMateria(), 'DELETE FROM dbo.Questoes_Banco WHERE id_materia = @id');
                await new sql.Request(transaction).input('id', sql.Int, id).query('DELETE FROM Materias WHERE id = @id');
                await transaction.commit();
            } catch (e) {
                await transaction.rollback();
                throw e;
            }
            void registrarAuditoria(pool, {
                categoria: 'materia',
                acao: 'exclusao',
                descricao: `Matéria removida (id ${id})`,
                entidade_tipo: 'materia',
                entidade_id: id,
                ...contextoExecutor(req),
            });
            respostaOk(res, { message: 'Matéria removida.' });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    // —— Grade curricular por turma/semestre ——
    app.get('/admin/grade-curricular', async (req, res) => {
        try {
            const pool = await poolConnect();
            await garantirTabelasGradeCurricular(pool);
            const [turmasRes, materiasRes, vinculosRes, configsRes, conteudosRes, professoresRes] = await Promise.all([
                pool.request().query('SELECT id, nome_turma, periodo FROM Turmas ORDER BY nome_turma ASC'),
                pool.request().query('SELECT id, nome_materia FROM Materias ORDER BY nome_materia ASC'),
                pool.request().query('SELECT id_turma, id_materia FROM Materia_Turmas'),
                pool.request().query('SELECT id_turma, nome_grade, periodicidade FROM Grade_Curricular_Config'),
                pool.request().query(`
                    SELECT id_turma, id_materia, conteudo_semestre, conteudo_bimestre_1, conteudo_bimestre_2, id_professor,
                           ementa_pdf_nome, ementa_pdf_mime,
                           CAST(CASE WHEN ementa_pdf IS NULL THEN 0 ELSE 1 END AS BIT) AS tem_ementa_pdf
                    FROM Grade_Curricular_Conteudos
                `),
                pool.request().query(`
                    SELECT pt.id_turma, u.id, u.nome
                    FROM Professor_Turmas pt
                    INNER JOIN Usuarios u ON u.id = pt.id_usuario
                    WHERE LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = N'professor'
                `),
            ]);

            const materiasPorTurma = {};
            for (const row of vinculosRes.recordset || []) {
                const tid = Number(row.id_turma);
                if (!materiasPorTurma[tid]) materiasPorTurma[tid] = [];
                materiasPorTurma[tid].push(Number(row.id_materia));
            }
            const configPorTurma = {};
            for (const row of configsRes.recordset || []) {
                configPorTurma[Number(row.id_turma)] = {
                    nome_grade: row.nome_grade || '',
                    periodicidade: row.periodicidade || 'semestre',
                };
            }
            const conteudosPorTurma = {};
            for (const row of conteudosRes.recordset || []) {
                const tid = Number(row.id_turma);
                const mid = Number(row.id_materia);
                if (!conteudosPorTurma[tid]) conteudosPorTurma[tid] = {};
                conteudosPorTurma[tid][mid] = {
                    conteudo_semestre: row.conteudo_semestre || '',
                    conteudo_bimestre_1: row.conteudo_bimestre_1 || '',
                    conteudo_bimestre_2: row.conteudo_bimestre_2 || '',
                    id_professor: row.id_professor ? Number(row.id_professor) : null,
                    ementa_pdf_nome: row.ementa_pdf_nome || '',
                    ementa_pdf_mime: row.ementa_pdf_mime || '',
                    tem_ementa_pdf: Boolean(row.tem_ementa_pdf),
                };
            }
            const professoresPorTurma = {};
            for (const row of dp.mapListaPii(professoresRes.recordset || [])) {
                const tid = Number(row.id_turma);
                if (!professoresPorTurma[tid]) professoresPorTurma[tid] = [];
                professoresPorTurma[tid].push({
                    id: Number(row.id),
                    nome: row.nome,
                });
            }

            const turmas = (turmasRes.recordset || []).map((t) => ({
                ...t,
                materias_ids: materiasPorTurma[Number(t.id)] || [],
                nome_grade: configPorTurma[Number(t.id)]?.nome_grade || '',
                periodicidade: configPorTurma[Number(t.id)]?.periodicidade || 'semestre',
                conteudos: conteudosPorTurma[Number(t.id)] || {},
                professores: professoresPorTurma[Number(t.id)] || [],
            }));

            respostaOk(res, {
                turmas,
                materias: materiasRes.recordset || [],
            });
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.put('/admin/grade-curricular/turmas/:idTurma/materias', async (req, res) => {
        const idTurma = parseInt(req.params.idTurma, 10);
        if (!Number.isFinite(idTurma)) {
            return res.status(400).json({ success: false, message: 'ID da turma inválido.' });
        }
        const materiasIds = Array.isArray(req.body?.materias_ids)
            ? [...new Set(req.body.materias_ids.map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n) && n > 0))]
            : [];
        const nomeGrade = String(req.body?.nome_grade || '').trim().slice(0, 150);
        const periodicidadeRaw = String(req.body?.periodicidade || 'semestre').trim().toLowerCase();
        const periodicidade = periodicidadeRaw === 'bimestre' ? 'bimestre' : 'semestre';
        const conteudos = req.body?.conteudos && typeof req.body.conteudos === 'object' ? req.body.conteudos : {};

        try {
            const pool = await poolConnect();
            await garantirTabelasGradeCurricular(pool);
            const transaction = new sql.Transaction(pool);
            await transaction.begin();
            try {
                const turma = await new sql.Request(transaction)
                    .input('id', sql.Int, idTurma)
                    .query('SELECT id, nome_turma, periodo FROM Turmas WHERE id = @id');
                if (!turma.recordset.length) {
                    await transaction.rollback();
                    return res.status(404).json({ success: false, message: 'Turma não encontrada.' });
                }
                const turmaAtual = turma.recordset[0];

                if (materiasIds.length > 0) {
                    const idsSql = materiasIds.join(',');
                    const duplicadas = await new sql.Request(transaction)
                        .input('t', sql.Int, idTurma)
                        .input('nomeTurma', sql.NVarChar, turmaAtual.nome_turma || '')
                        .query(`
                            SELECT TOP 1 m.nome_materia, t.nome_turma
                            FROM Materia_Turmas mt
                            INNER JOIN Turmas t ON t.id = mt.id_turma
                            INNER JOIN Materias m ON m.id = mt.id_materia
                            WHERE mt.id_turma <> @t
                              AND mt.id_materia IN (${idsSql})
                              AND LEFT(t.nome_turma, CHARINDEX(' - ', t.nome_turma + ' - ') - 1)
                                  = LEFT(@nomeTurma, CHARINDEX(' - ', @nomeTurma + ' - ') - 1)
                        `);
                    if (duplicadas.recordset.length) {
                        const dup = duplicadas.recordset[0];
                        await transaction.rollback();
                        return res.status(400).json({
                            success: false,
                            message: `A matéria "${dup.nome_materia}" já está em ${dup.nome_turma}. Remova de lá antes de usar em outro semestre.`,
                        });
                    }
                }

                const professoresIds = [
                    ...new Set(
                        materiasIds
                            .map((idMateria) => {
                                const c = conteudos[String(idMateria)] || conteudos[idMateria] || {};
                                const idProf = parseInt(c.id_professor, 10);
                                return Number.isFinite(idProf) && idProf > 0 ? idProf : null;
                            })
                            .filter(Boolean),
                    ),
                ];
                if (professoresIds.length > 0) {
                    const idsProfSql = professoresIds.join(',');
                    const professoresValidos = await new sql.Request(transaction)
                        .input('t', sql.Int, idTurma)
                        .query(`
                            SELECT COUNT(*) AS n
                            FROM Professor_Turmas pt
                            INNER JOIN Usuarios u ON u.id = pt.id_usuario
                            WHERE pt.id_turma = @t
                              AND pt.id_usuario IN (${idsProfSql})
                              AND LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = N'professor'
                        `);
                    const totalValidos = Number(professoresValidos.recordset[0]?.n) || 0;
                    if (totalValidos !== professoresIds.length) {
                        await transaction.rollback();
                        return res.status(400).json({
                            success: false,
                            message: 'Um professor selecionado não está vinculado a este curso/semestre.',
                        });
                    }
                }

                const pdfsExistentes = {};
                const pdfsRes = await new sql.Request(transaction)
                    .input('t', sql.Int, idTurma)
                    .query(`
                        SELECT id_materia, ementa_pdf, ementa_pdf_nome, ementa_pdf_mime
                        FROM Grade_Curricular_Conteudos
                        WHERE id_turma = @t
                    `);
                for (const row of pdfsRes.recordset || []) {
                    pdfsExistentes[Number(row.id_materia)] = {
                        buffer: row.ementa_pdf || null,
                        nome: row.ementa_pdf_nome || null,
                        mime: row.ementa_pdf_mime || null,
                    };
                }

                await new sql.Request(transaction)
                    .input('t', sql.Int, idTurma)
                    .query('DELETE FROM Materia_Turmas WHERE id_turma = @t');
                await new sql.Request(transaction)
                    .input('t', sql.Int, idTurma)
                    .query('DELETE FROM Grade_Curricular_Conteudos WHERE id_turma = @t');

                await new sql.Request(transaction)
                    .input('t', sql.Int, idTurma)
                    .input('nome', sql.NVarChar, nomeGrade || null)
                    .input('periodicidade', sql.VarChar, periodicidade)
                    .query(`
                        IF EXISTS (SELECT 1 FROM Grade_Curricular_Config WHERE id_turma = @t)
                            UPDATE Grade_Curricular_Config
                            SET nome_grade = @nome,
                                periodicidade = @periodicidade,
                                atualizado_em = GETDATE()
                            WHERE id_turma = @t
                        ELSE
                            INSERT INTO Grade_Curricular_Config (id_turma, nome_grade, periodicidade)
                            VALUES (@t, @nome, @periodicidade)
                    `);

                for (const idMateria of materiasIds) {
                    await new sql.Request(transaction)
                        .input('t', sql.Int, idTurma)
                        .input('m', sql.Int, idMateria)
                        .query('INSERT INTO Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)');

                    const c = conteudos[String(idMateria)] || conteudos[idMateria] || {};
                    const pdfBase64 = String(c.ementa_pdf_base64 || '').replace(/^data:application\/pdf;base64,/i, '');
                    const pdfNovo = pdfBase64 ? Buffer.from(pdfBase64, 'base64') : null;
                    const pdfAnterior = pdfsExistentes[Number(idMateria)] || {};
                    const removerPdf = c.remover_ementa_pdf === true;
                    const pdfBuffer = removerPdf ? null : (pdfNovo || pdfAnterior.buffer || null);
                    const pdfNome = removerPdf ? null : (pdfNovo ? String(c.ementa_pdf_nome || 'ementa.pdf').slice(0, 260) : pdfAnterior.nome || null);
                    const pdfMime = removerPdf ? null : (pdfNovo ? 'application/pdf' : pdfAnterior.mime || null);
                    await new sql.Request(transaction)
                        .input('t', sql.Int, idTurma)
                        .input('m', sql.Int, idMateria)
                        .input('semestre', sql.NVarChar, String(c.conteudo_semestre || '').trim() || null)
                        .input('b1', sql.NVarChar, String(c.conteudo_bimestre_1 || '').trim() || null)
                        .input('b2', sql.NVarChar, String(c.conteudo_bimestre_2 || '').trim() || null)
                        .input('prof', sql.Int, parseInt(c.id_professor, 10) || null)
                        .input('pdf', sql.VarBinary(sql.MAX), pdfBuffer)
                        .input('pdfNome', sql.NVarChar, pdfNome)
                        .input('pdfMime', sql.VarChar, pdfMime)
                        .query(`
                            INSERT INTO Grade_Curricular_Conteudos (
                                id_turma, id_materia, conteudo_semestre, conteudo_bimestre_1, conteudo_bimestre_2,
                                id_professor, ementa_pdf, ementa_pdf_nome, ementa_pdf_mime
                            )
                            VALUES (@t, @m, @semestre, @b1, @b2, @prof, @pdf, @pdfNome, @pdfMime)
                        `);
                }

                await transaction.commit();
                void registrarAuditoria(pool, {
                    categoria: 'materia',
                    acao: 'grade_curricular',
                    descricao: `Grade curricular atualizada: ${turmaAtual.nome_turma} (${turmaAtual.periodo})`,
                    entidade_tipo: 'turma',
                    entidade_id: idTurma,
                    detalhes: { nome_grade: nomeGrade, periodicidade, materias_ids: materiasIds },
                    ...contextoExecutor(req),
                });

                respostaOk(res, {
                    message: 'Grade curricular salva.',
                    id_turma: idTurma,
                    nome_grade: nomeGrade,
                    periodicidade,
                    materias_ids: materiasIds,
                });
            } catch (e) {
                await transaction.rollback();
                throw e;
            }
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.get('/admin/grade-curricular/turmas/:idTurma/materias/:idMateria/ementa-pdf', async (req, res) => {
        const idTurma = parseInt(req.params.idTurma, 10);
        const idMateria = parseInt(req.params.idMateria, 10);
        if (!Number.isFinite(idTurma) || !Number.isFinite(idMateria)) {
            return res.status(400).json({ success: false, message: 'IDs inválidos.' });
        }
        try {
            const pool = await poolConnect();
            await garantirTabelasGradeCurricular(pool);
            const r = await pool.request()
                .input('t', sql.Int, idTurma)
                .input('m', sql.Int, idMateria)
                .query(`
                    SELECT ementa_pdf, ementa_pdf_nome, ementa_pdf_mime
                    FROM Grade_Curricular_Conteudos
                    WHERE id_turma = @t AND id_materia = @m AND ementa_pdf IS NOT NULL
                `);
            if (!r.recordset.length) {
                return res.status(404).json({ success: false, message: 'PDF da ementa não encontrado.' });
            }
            const row = r.recordset[0];
            res.setHeader('Content-Type', row.ementa_pdf_mime || 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${String(row.ementa_pdf_nome || 'ementa.pdf').replace(/"/g, '')}"`);
            return res.send(row.ementa_pdf);
        } catch (err) {
            respostaErro(res, err);
        }
    });

    app.delete('/admin/grade-curricular/turmas/:idTurma', async (req, res) => {
        const idTurma = parseInt(req.params.idTurma, 10);
        if (!Number.isFinite(idTurma)) {
            return res.status(400).json({ success: false, message: 'ID da turma inválido.' });
        }

        try {
            const pool = await poolConnect();
            await garantirTabelasGradeCurricular(pool);
            const turma = await pool
                .request()
                .input('id', sql.Int, idTurma)
                .query('SELECT id, nome_turma, periodo FROM Turmas WHERE id = @id');
            if (!turma.recordset.length) {
                return res.status(404).json({ success: false, message: 'Turma não encontrada.' });
            }

            await pool.request().input('t', sql.Int, idTurma).query('DELETE FROM Materia_Turmas WHERE id_turma = @t');
            await pool.request().input('t', sql.Int, idTurma).query('DELETE FROM Grade_Curricular_Conteudos WHERE id_turma = @t');
            await pool.request().input('t', sql.Int, idTurma).query('DELETE FROM Grade_Curricular_Config WHERE id_turma = @t');

            const t = turma.recordset[0];
            void registrarAuditoria(pool, {
                categoria: 'materia',
                acao: 'grade_curricular_exclusao',
                descricao: `Grade curricular removida: ${t.nome_turma} (${t.periodo})`,
                entidade_tipo: 'turma',
                entidade_id: idTurma,
                ...contextoExecutor(req),
            });

            respostaOk(res, { message: 'Grade curricular removida.' });
        } catch (err) {
            respostaErro(res, err);
        }
    });
}

module.exports = { registerAdminRoutes };
