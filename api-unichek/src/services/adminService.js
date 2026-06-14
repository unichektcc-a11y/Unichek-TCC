/**
 * Regras de negócio do painel administrativo — cadastros, vínculos e solicitações.
 * Rotas finas em adminRoutes.js; lógica concentrada aqui.
 */
const sql = require('mssql');

const TIPOS_USUARIO = new Set(['aluno', 'professor', 'admin']);

function erroValidacao(mensagem, codigo = 'validacao') {
    const e = new Error(mensagem);
    e.codigo = codigo;
    e.statusHttp = 400;
    return e;
}

function normalizarPayloadUsuario(body = {}) {
    const tipo = String(body.tipo || 'aluno').trim().toLowerCase();
    const turmasProfessor = Array.isArray(body.turmas_professor)
        ? body.turmas_professor
        : Array.isArray(body.turmas_ids)
          ? body.turmas_ids
          : [];
    return {
        nome: String(body.nome || '').trim(),
        ra: String(body.ra || '').trim(),
        email: body.email != null && String(body.email).trim() ? String(body.email).trim() : null,
        tipo,
        id_turma: tipo === 'aluno' ? body.id_turma ?? null : null,
        turmas_professor: tipo === 'professor' ? turmasProfessor.map((x) => parseInt(x, 10)).filter((n) => n > 0) : [],
        senha: body.senha != null ? String(body.senha).trim() : '',
        id_solicitacao_acesso:
            body.id_solicitacao_acesso != null
                ? parseInt(body.id_solicitacao_acesso, 10)
                : body.id != null && body.origem === 'solicitacao'
                  ? parseInt(body.id, 10)
                  : null,
    };
}

function validarPayloadUsuario(payload, { exigirSenha = false } = {}) {
    if (!payload.nome) throw erroValidacao('Nome é obrigatório.');
    if (!payload.ra) throw erroValidacao('RA é obrigatório.');
    if (!TIPOS_USUARIO.has(payload.tipo)) {
        throw erroValidacao('Tipo de perfil inválido. Use: aluno, professor ou admin.');
    }
    if (exigirSenha && !payload.senha) {
        throw erroValidacao('Senha é obrigatória para esta operação.');
    }
}

async function vincularTurmasProfessor(transaction, userId, turmasIds) {
    for (const tId of turmasIds) {
        await new sql.Request(transaction)
            .input('u', sql.Int, userId)
            .input('t', sql.Int, tId)
            .query('INSERT INTO Professor_Turmas (id_usuario, id_turma) VALUES (@u, @t)');
    }
}

async function colunaAtivoSql(deps, pool) {
    const temAtivo = await deps.usuariosTemAtivo(pool);
    return {
        temAtivo,
        selectAtivo: temAtivo ? 'u.ativo' : 'CAST(1 AS BIT) AS ativo',
        filtroAtivos: temAtivo ? 'AND u.ativo = 1' : '',
    };
}

async function buscarUsuarioPorRaTipo(pool, deps, ra, tipo) {
    const { temAtivo } = await colunaAtivoSql(deps, pool);
    const colAtivo = temAtivo ? 'ativo' : 'CAST(1 AS BIT) AS ativo';
    const result = await pool
        .request()
        .input('ra', sql.VarChar, String(ra || '').trim())
        .input('tipo', sql.VarChar, String(tipo || '').trim())
        .query(`
            SELECT id, ra, tipo, ${colAtivo}
            FROM Usuarios
            WHERE ra = @ra AND LOWER(tipo) = LOWER(@tipo)
        `);
    const row = result.recordset[0] || null;
    if (!row) return null;
    return { ...row, ativo: row.ativo !== false && row.ativo !== 0 };
}

async function finalizarSolicitacaoAcesso(transaction, { idSolicitacao, ra }) {
    if (idSolicitacao && Number.isFinite(idSolicitacao)) {
        await new sql.Request(transaction)
            .input('id', sql.Int, idSolicitacao)
            .query("UPDATE SolicitacoesAcesso SET status = 'aprovado' WHERE id = @id");
        return;
    }
    if (ra) {
        await new sql.Request(transaction)
            .input('ra', sql.VarChar, ra)
            .query('DELETE FROM SolicitacoesAcesso WHERE ra = @ra');
    }
}

/**
 * Reativa usuário inativo (mesmo RA) e atualiza cadastro.
 */
async function reativarUsuario(pool, deps, userId, payload, opts = {}) {
    const { dp, SENHA_PADRAO, usuariosTemPrecisaAlterarSenha, enviarEmailAcessoUniCheckCriado } = deps;
    validarPayloadUsuario(payload);

    const snHash =
        payload.senha && String(payload.senha).trim()
            ? await dp.hashSenhaComRequisitos(payload.senha)
            : await dp.hashSenha(SENHA_PADRAO);

    const grava = dp.prepararUsuarioParaBanco({
        nome: payload.nome,
        ra: payload.ra,
        email: payload.email,
        senhaHash: snHash,
        tipo: payload.tipo,
        id_turma: payload.id_turma,
    });

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
        const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
        const temAtivo = await deps.usuariosTemAtivo(pool);
        const setAtivo = temAtivo ? ', ativo = 1' : '';
        const setPrecisa = temPrecisa ? ', precisa_alterar_senha = 1' : '';

        await new sql.Request(transaction)
            .input('id', sql.Int, userId)
            .input('nome', sql.NVarChar, grava.nome)
            .input('ra', sql.VarChar, grava.ra)
            .input('email', sql.NVarChar, grava.email)
            .input('senha', sql.VarChar, grava.senha)
            .input('tipo', sql.VarChar, grava.tipo)
            .input('id_turma', sql.Int, grava.id_turma)
            .query(`
                UPDATE Usuarios
                SET nome = @nome, ra = @ra, email = @email, senha = @senha,
                    tipo = @tipo, id_turma = @id_turma
                    ${setAtivo}${setPrecisa}
                WHERE id = @id
            `);

        if (payload.tipo === 'professor') {
            await new sql.Request(transaction)
                .input('u', sql.Int, userId)
                .query('DELETE FROM Professor_Turmas WHERE id_usuario = @u');
            if (payload.turmas_professor.length) {
                await vincularTurmasProfessor(transaction, userId, payload.turmas_professor);
            }
        }

        await finalizarSolicitacaoAcesso(transaction, {
            idSolicitacao: payload.id_solicitacao_acesso,
            ra: payload.ra,
        });

        await transaction.commit();

        if (!opts.silenciarEmail && payload.email) {
            void enviarEmailAcessoUniCheckCriado({
                para: payload.email,
                nome: payload.nome,
                ra: payload.ra,
                tipo: payload.tipo,
                senhaPadrao: SENHA_PADRAO,
            }).then((r) => {
                if (!r.ok && !r.skipped) console.warn('[UniCheck mail] Reativação:', r.error);
            });
        }

        return { userId, payload, reativado: true };
    } catch (e) {
        await transaction.rollback();
        if (/unique|duplicate|violation/i.test(e.message || '')) {
            throw erroValidacao('Já existe outro usuário ativo com este RA.', 'ra_duplicado');
        }
        throw e;
    }
}

/**
 * Cria usuário (cadastro direto ou após aprovação de solicitação).
 * @returns {Promise<{ userId: number, payload: object }>}
 */
async function criarUsuario(pool, deps, payload, opts = {}) {
    const { dp, SENHA_PADRAO, usuariosTemPrecisaAlterarSenha, enviarEmailAcessoUniCheckCriado } = deps;
    validarPayloadUsuario(payload);

    const existente = await buscarUsuarioPorRaTipo(pool, deps, payload.ra, payload.tipo);
    if (existente) {
        if (!existente.ativo) {
            return reativarUsuario(pool, deps, existente.id, payload, opts);
        }
        throw erroValidacao('Já existe um usuário ativo com este RA e perfil.', 'ra_duplicado');
    }

    const snHash =
        payload.senha && String(payload.senha).trim()
            ? await dp.hashSenhaComRequisitos(payload.senha)
            : await dp.hashSenha(SENHA_PADRAO);
    const grava = dp.prepararUsuarioParaBanco({
        nome: payload.nome,
        ra: payload.ra,
        email: payload.email,
        senhaHash: snHash,
        tipo: payload.tipo,
        id_turma: payload.id_turma,
    });

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
        const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
        const temAtivo = await deps.usuariosTemAtivo(pool);
        const colsAtivo = temAtivo ? ', ativo' : '';
        const valsAtivo = temAtivo ? ', 1' : '';
        const sqlInsert = temPrecisa
            ? `INSERT INTO Usuarios (nome, ra, email, senha, tipo, id_turma, precisa_alterar_senha${colsAtivo}) OUTPUT INSERTED.id VALUES (@nome, @ra, @email, @senha, @tipo, @id_turma, 1${valsAtivo})`
            : `INSERT INTO Usuarios (nome, ra, email, senha, tipo, id_turma${colsAtivo}) OUTPUT INSERTED.id VALUES (@nome, @ra, @email, @senha, @tipo, @id_turma${valsAtivo})`;

        const result = await new sql.Request(transaction)
            .input('nome', sql.NVarChar, grava.nome)
            .input('ra', sql.VarChar, grava.ra)
            .input('email', sql.NVarChar, grava.email)
            .input('senha', sql.VarChar, grava.senha)
            .input('tipo', sql.VarChar, grava.tipo)
            .input('id_turma', sql.Int, grava.id_turma)
            .query(sqlInsert);

        const userId = result.recordset[0].id;

        if (payload.tipo === 'professor' && payload.turmas_professor.length) {
            await vincularTurmasProfessor(transaction, userId, payload.turmas_professor);
        }

        await finalizarSolicitacaoAcesso(transaction, {
            idSolicitacao: payload.id_solicitacao_acesso,
            ra: payload.ra,
        });

        await transaction.commit();

        if (!opts.silenciarEmail && payload.email) {
            void enviarEmailAcessoUniCheckCriado({
                para: payload.email,
                nome: payload.nome,
                ra: payload.ra,
                tipo: payload.tipo,
                senhaPadrao: SENHA_PADRAO,
            }).then((r) => {
                if (!r.ok && !r.skipped) console.warn('[UniCheck mail] Cadastro:', r.error);
            });
        }

        return { userId, payload };
    } catch (e) {
        await transaction.rollback();
        if (/unique|duplicate|violation/i.test(e.message || '')) {
            throw erroValidacao('Já existe um usuário com este RA.', 'ra_duplicado');
        }
        throw e;
    }
}

async function atualizarUsuario(pool, deps, userId, payload) {
    const { dp, usuariosTemPrecisaAlterarSenha } = deps;
    validarPayloadUsuario(payload);

    /** Só altera senha se o admin digitou uma nova (evita ISNULL/'' corromper o hash). */
    const senhaInformada = payload.senha && String(payload.senha).trim().length > 0;
    const senhaNovaHash = senhaInformada ? await dp.hashSenhaComRequisitos(payload.senha) : null;

    const grava = dp.prepararUsuarioParaBanco({
        nome: payload.nome,
        ra: payload.ra,
        email: payload.email,
        tipo: payload.tipo,
        id_turma: payload.id_turma,
    });

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
        const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
        const sqlDados = `
            UPDATE Usuarios 
            SET nome=@nome, ra=@ra, email=@email, tipo=@tipo, id_turma=@id_turma
            WHERE id=@id
        `;

        await new sql.Request(transaction)
            .input('id', sql.Int, userId)
            .input('nome', sql.NVarChar, grava.nome)
            .input('ra', sql.VarChar, grava.ra)
            .input('email', sql.NVarChar, grava.email)
            .input('tipo', sql.VarChar, grava.tipo)
            .input('id_turma', sql.Int, grava.id_turma)
            .query(sqlDados);

        if (senhaNovaHash) {
            const sqlSenha = temPrecisa
                ? `UPDATE Usuarios SET senha=@senha, precisa_alterar_senha=0 WHERE id=@id`
                : `UPDATE Usuarios SET senha=@senha WHERE id=@id`;
            await new sql.Request(transaction)
                .input('id', sql.Int, userId)
                .input('senha', sql.VarChar, senhaNovaHash)
                .query(sqlSenha);
        }

        if (payload.tipo === 'professor') {
            await new sql.Request(transaction)
                .input('u', sql.Int, userId)
                .query('DELETE FROM Professor_Turmas WHERE id_usuario = @u');
            if (payload.turmas_professor.length) {
                await vincularTurmasProfessor(transaction, userId, payload.turmas_professor);
            }
        }

        await transaction.commit();
        return { userId, payload, senhaAlterada: !!senhaNovaHash };
    } catch (e) {
        await transaction.rollback();
        if (/unique|duplicate|violation/i.test(e.message || '')) {
            throw erroValidacao('Já existe outro usuário com este RA.', 'ra_duplicado');
        }
        throw e;
    }
}

async function inativarUsuario(pool, deps, userId) {
    const temAtivo = await deps.usuariosTemAtivo(pool);
    if (!temAtivo) {
        throw erroValidacao('Recurso de inativação indisponível. Execute a migração de usuário ativo.', 'ativo_indisponivel');
    }
    const result = await pool
        .request()
        .input('id', sql.Int, userId)
        .query('UPDATE Usuarios SET ativo = 0 WHERE id = @id AND ativo = 1');
    if (!result.rowsAffected[0]) {
        const e = new Error('Usuário não encontrado ou já está inativo.');
        e.statusHttp = 404;
        throw e;
    }
    return { userId };
}

/** Reativa cadastro existente sem alterar nome, RA ou vínculos. */
async function reativarUsuarioPorId(pool, deps, userId) {
    const { dp, SENHA_PADRAO, usuariosTemPrecisaAlterarSenha } = deps;
    const temAtivo = await deps.usuariosTemAtivo(pool);
    if (!temAtivo) {
        throw erroValidacao('Recurso de reativação indisponível. Execute a migração de usuário ativo.', 'ativo_indisponivel');
    }

    const row = await pool.request().input('id', sql.Int, userId).query(`
        SELECT id, nome, ra, email, tipo, ativo FROM Usuarios WHERE id = @id
    `);
    if (!row.recordset.length) {
        const e = new Error('Usuário não encontrado.');
        e.statusHttp = 404;
        throw e;
    }
    const u = row.recordset[0];
    if (u.ativo !== false && u.ativo !== 0) {
        throw erroValidacao('Este usuário já está ativo.', 'usuario_ja_ativo');
    }

    const snHash = await dp.hashSenha(SENHA_PADRAO);
    const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
    const setPrecisa = temPrecisa ? ', precisa_alterar_senha = 1' : '';

    await pool
        .request()
        .input('id', sql.Int, userId)
        .input('senha', sql.VarChar, snHash)
        .query(`
            UPDATE Usuarios
            SET ativo = 1, senha = @senha${setPrecisa}
            WHERE id = @id
        `);

    return {
        userId,
        nome: u.nome,
        ra: u.ra,
        tipo: u.tipo,
        email: u.email,
    };
}

async function listarUsuarios(pool, deps) {
    const { dp, usuarioSemSenha, usuariosTemPrecisaAlterarSenha } = deps;
    const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
    const { selectAtivo, temAtivo } = await colunaAtivoSql(deps, pool);
    const colPrecisa = temPrecisa ? 'u.precisa_alterar_senha' : 'CAST(0 AS BIT) AS precisa_alterar_senha';
    const orderAtivo = temAtivo ? 'u.ativo DESC, ' : '';
    const result = await pool.request().query(`
        SELECT u.id, u.nome, u.ra, u.email, u.tipo, u.id_turma,
               ${colPrecisa},
               ${selectAtivo},
               t.nome_turma AS nome_turma_aluno,
               t.periodo AS turno_aluno
        FROM Usuarios u
        LEFT JOIN Turmas t ON u.id_turma = t.id
        ORDER BY ${orderAtivo}u.tipo ASC, u.nome ASC
    `);

    const lista = await Promise.all(
        (result.recordset || []).map(async (u) => {
            const base = usuarioSemSenha(u);
            if (u.tipo === 'professor') {
                const resTurmas = await pool
                    .request()
                    .input('userId', sql.Int, u.id)
                    .query('SELECT id_turma FROM Professor_Turmas WHERE id_usuario = @userId');
                const ids = resTurmas.recordset.map((r) => r.id_turma);
            return {
                ...base,
                turmas_ids: ids,
                turmas_vinc: ids,
                nome_turma: ids.length > 0 ? `Gestor de ${ids.length} turmas` : 'Sem Turmas',
                turno_usuario: '-',
                precisa_alterar_senha: Boolean(u.precisa_alterar_senha),
                ativo: u.ativo !== false && u.ativo !== 0,
            };
        }
            return {
                ...base,
                turmas_ids: [],
                turmas_vinc: [],
                nome_turma: u.nome_turma_aluno || 'Sem Vínculo',
                turno_usuario: u.turno_aluno || '-',
                precisa_alterar_senha: Boolean(u.precisa_alterar_senha),
                ativo: u.ativo !== false && u.ativo !== 0,
            };
        }),
    );

    return dp.ordenarPorCampo(lista, 'nome');
}

async function listarPendencias(pool, deps) {
    const { dp, solicitacoesSenhaTemFluxoEmail } = deps;
    const fluxoEmail = await solicitacoesSenhaTemFluxoEmail(pool);
    const acessos = await pool.request().query(`
        SELECT id, nome, ra, email, tipo, status
        FROM SolicitacoesAcesso
        WHERE LOWER(status) = 'pendente'
        ORDER BY id DESC
    `);
    const filtroSenhaExtra = fluxoEmail ? 'AND (s.email_confirmado = 1)' : '';
    const senhas = await pool.request().query(`
        SELECT s.id, s.ra_usuario, u.nome, s.data_pedido
        FROM SolicitacoesSenha s
        JOIN Usuarios u ON s.ra_usuario = u.ra
        WHERE LOWER(s.status) = 'pendente'
          ${filtroSenhaExtra}
        ORDER BY s.data_pedido DESC
    `);

    const acessoLista = (acessos.recordset || []).map(dp.descriptografarSolicitacaoAcesso);
    const senhaLista = dp.mapListaPii(senhas.recordset || []);

    return {
        acesso: acessoLista,
        senha: senhaLista,
        novosAcessos: acessoLista,
        resetsSenha: senhaLista,
    };
}

async function aprovarSolicitacaoAcesso(pool, deps, idSolicitacao, bodyExtra = {}) {
    const id = parseInt(idSolicitacao, 10);
    if (!Number.isFinite(id)) throw erroValidacao('ID da solicitação inválido.');

    const row = await pool.request().input('id', sql.Int, id).query(`
        SELECT id, nome, ra, email, tipo
        FROM SolicitacoesAcesso
        WHERE id = @id AND LOWER(status) = 'pendente'
    `);
    if (!row.recordset.length) {
        const e = new Error('Solicitação não encontrada ou já foi tratada.');
        e.statusHttp = 404;
        throw e;
    }

    const sol = deps.dp.descriptografarSolicitacaoAcesso(row.recordset[0]);
    const payload = normalizarPayloadUsuario({
        nome: bodyExtra.nome || sol.nome,
        ra: bodyExtra.ra || sol.ra,
        email: bodyExtra.email ?? sol.email,
        tipo: bodyExtra.tipo || sol.tipo,
        id_turma: bodyExtra.id_turma,
        turmas_professor: bodyExtra.turmas_professor,
        id_solicitacao_acesso: id,
    });

    return criarUsuario(pool, deps, payload);
}

function normalizarPayloadMateria(body = {}) {
    const professores = Array.isArray(body.professores)
        ? body.professores
        : Array.isArray(body.professores_ids)
          ? body.professores_ids
          : [];
    const turmas = Array.isArray(body.turmas)
        ? body.turmas
        : Array.isArray(body.turmas_ids)
          ? body.turmas_ids
          : [];
    return {
        nome_materia: String(body.nome_materia || '').trim(),
        professores: professores.map((x) => parseInt(x, 10)).filter((n) => n > 0),
        turmas: turmas.map((x) => parseInt(x, 10)).filter((n) => n > 0),
    };
}

async function salvarMateria(pool, payload, materiaId = null) {
    if (!payload.nome_materia) throw erroValidacao('Nome da matéria é obrigatório.');

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
        let id = materiaId;
        if (id) {
            await new sql.Request(transaction)
                .input('id', sql.Int, id)
                .input('nome', sql.VarChar, payload.nome_materia)
                .query('UPDATE Materias SET nome_materia = @nome WHERE id = @id');
            await new sql.Request(transaction)
                .input('id', sql.Int, id)
                .query('DELETE FROM Materia_Professores WHERE id_materia = @id');
            await new sql.Request(transaction)
                .input('id', sql.Int, id)
                .query('DELETE FROM Materia_Turmas WHERE id_materia = @id');
        } else {
            const resMat = await new sql.Request(transaction)
                .input('nome', sql.VarChar, payload.nome_materia)
                .query('INSERT INTO Materias (nome_materia) OUTPUT INSERTED.id VALUES (@nome)');
            id = resMat.recordset[0].id;
        }

        for (const profId of payload.professores) {
            await new sql.Request(transaction)
                .input('m', sql.Int, id)
                .input('p', sql.Int, profId)
                .query('INSERT INTO Materia_Professores (id_materia, id_professor) VALUES (@m, @p)');
        }
        for (const turmaId of payload.turmas) {
            await new sql.Request(transaction)
                .input('m', sql.Int, id)
                .input('t', sql.Int, turmaId)
                .query('INSERT INTO Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)');
        }

        await transaction.commit();
        return { materiaId: id, payload };
    } catch (e) {
        await transaction.rollback();
        throw e;
    }
}

async function listarMaterias(pool, deps) {
    const { dp } = deps;
    const resMat = await pool.request().query('SELECT id, nome_materia FROM Materias ORDER BY nome_materia ASC');
    const resTurmas = await pool.request().query(`
        SELECT mt.id_materia, t.id, t.nome_turma, t.periodo
        FROM Materia_Turmas mt
        JOIN Turmas t ON mt.id_turma = t.id
    `);
    const resProfs = await pool.request().query(`
        SELECT mp.id_materia, u.id, u.nome
        FROM Materia_Professores mp
        JOIN Usuarios u ON mp.id_professor = u.id
    `);
    const profsDec = dp.mapListaPii(resProfs.recordset || []);

    return (resMat.recordset || []).map((m) => {
        const minhasTurmas = resTurmas.recordset.filter((t) => t.id_materia === m.id);
        const meusProfs = profsDec.filter((p) => p.id_materia === m.id);
        return {
            id: m.id,
            nome_materia: m.nome_materia,
            turmas_nomes: minhasTurmas.map((t) => t.nome_turma).join(', '),
            professores_nomes: meusProfs.map((p) => p.nome).join(', '),
            turmas_ids: minhasTurmas.map((t) => t.id),
            professores_ids: meusProfs.map((p) => p.id),
        };
    });
}

module.exports = {
    TIPOS_USUARIO,
    normalizarPayloadUsuario,
    validarPayloadUsuario,
    criarUsuario,
    reativarUsuario,
    reativarUsuarioPorId,
    inativarUsuario,
    atualizarUsuario,
    listarUsuarios,
    listarPendencias,
    aprovarSolicitacaoAcesso,
    normalizarPayloadMateria,
    salvarMateria,
    listarMaterias,
    erroValidacao,
};
