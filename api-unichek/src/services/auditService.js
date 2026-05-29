const sql = require('mssql');
const dbConfig = require('../config/dbConfig');
const dp = require('./dataProtection');
const dtBr = require('../lib/dateTimeBr');

let tabelaAuditoriaOk = null;

async function auditoriaDisponivel(pool) {
    if (tabelaAuditoriaOk === true) return true;
    if (tabelaAuditoriaOk === false) return false;
    try {
        const r = await pool.request().query(
            "SELECT 1 AS ok FROM sys.tables WHERE name = 'Audit_Log' AND schema_id = SCHEMA_ID('dbo')",
        );
        tabelaAuditoriaOk = !!(r.recordset && r.recordset.length);
    } catch {
        tabelaAuditoriaOk = false;
    }
    return tabelaAuditoriaOk;
}

/**
 * Registra evento de auditoria (falha silenciosa se tabela não existir).
 */
async function registrarAuditoria(poolOuNull, opts = {}) {
    const {
        categoria,
        acao,
        descricao,
        id_usuario_executor = null,
        nome_executor = null,
        tipo_executor = null,
        entidade_tipo = null,
        entidade_id = null,
        detalhes = null,
        origem = 'api',
    } = opts;

    if (!categoria || !acao || !descricao) return;

    try {
        const pool = poolOuNull || (await sql.connect(dbConfig));
        if (!(await auditoriaDisponivel(pool))) return;

        let detalhesJson = null;
        if (detalhes != null) {
            try {
                detalhesJson = JSON.stringify(detalhes);
            } catch {
                detalhesJson = null;
            }
        }

        await pool
            .request()
            .input('cat', sql.NVarChar(60), String(categoria).slice(0, 60))
            .input('acao', sql.NVarChar(80), String(acao).slice(0, 80))
            .input('desc', sql.NVarChar(500), String(descricao).slice(0, 500))
            .input('idExec', sql.Int, id_usuario_executor != null ? Number(id_usuario_executor) : null)
            .input('nomExec', sql.NVarChar(200), nome_executor ? String(nome_executor).slice(0, 200) : null)
            .input('tipoExec', sql.NVarChar(30), tipo_executor ? String(tipo_executor).slice(0, 30) : null)
            .input('entTipo', sql.NVarChar(60), entidade_tipo ? String(entidade_tipo).slice(0, 60) : null)
            .input('entId', sql.Int, entidade_id != null ? Number(entidade_id) : null)
            .input('det', sql.NVarChar(sql.MAX), detalhesJson)
            .input('orig', sql.NVarChar(40), String(origem || 'api').slice(0, 40))
            .query(`
                INSERT INTO dbo.Audit_Log (
                    categoria, acao, descricao,
                    id_usuario_executor, nome_executor, tipo_executor,
                    entidade_tipo, entidade_id, detalhes_json, origem
                ) VALUES (
                    @cat, @acao, @desc,
                    @idExec, @nomExec, @tipoExec,
                    @entTipo, @entId, @det, @orig
                )
            `);
    } catch (e) {
        console.warn('[UniCheck audit]', e.message || e);
    }
}

function contextoExecutor(req, fallbackNome = 'Administrador') {
    const b = req?.body || {};
    return {
        id_usuario_executor: b.id_executor ?? b.id_admin_executor ?? null,
        nome_executor: b.nome_executor ?? b.nome_admin ?? fallbackNome,
        tipo_executor: b.tipo_executor ?? 'admin',
    };
}

async function listarAuditoria(poolOuNull, { categoria = null, limite = 80, offset = 0 } = {}) {
    const pool = poolOuNull || (await sql.connect(dbConfig));
    if (!(await auditoriaDisponivel(pool))) {
        return { disponivel: false, lista: [], total: 0 };
    }

    const lim = Math.min(200, Math.max(1, parseInt(String(limite), 10) || 80));
    const off = Math.max(0, parseInt(String(offset), 10) || 0);
    const cat = categoria && String(categoria).trim() && String(categoria).toLowerCase() !== 'todas'
        ? String(categoria).trim().toLowerCase()
        : null;

    const req = pool.request().input('lim', sql.Int, lim).input('off', sql.Int, off);
    let filtro = '';
    if (cat) {
        req.input('cat', sql.NVarChar(60), cat);
        filtro = 'WHERE LOWER(LTRIM(categoria)) = @cat';
    }

    const r = await req.query(`
        SELECT id, categoria, acao, descricao,
               id_usuario_executor, nome_executor, tipo_executor,
               entidade_tipo, entidade_id, detalhes_json, origem,
               CONVERT(varchar(19), dt_evento, 120) AS dt_evento
        FROM dbo.Audit_Log
        ${filtro}
        ORDER BY dt_evento DESC
        OFFSET @off ROWS FETCH NEXT @lim ROWS ONLY
    `);

    const reqCount = pool.request();
    if (cat) reqCount.input('cat', sql.NVarChar(60), cat);
    const rc2 = await reqCount.query(`
        SELECT COUNT(*) AS n FROM dbo.Audit_Log
        ${cat ? 'WHERE LOWER(LTRIM(categoria)) = @cat' : ''}
    `);
    const total = Number(rc2.recordset[0]?.n) || 0;

    const lista = dp.mapListaPii(r.recordset || []).map((row) => {
        let detalhes = null;
        if (row.detalhes_json) {
            try {
                detalhes = JSON.parse(row.detalhes_json);
            } catch {
                detalhes = null;
            }
        }
        return {
            ...row,
            dt_evento: dtBr.formatarDataHoraBr(row.dt_evento, { vazio: row.dt_evento }),
            detalhes,
        };
    });

    return { disponivel: true, lista, total };
}

async function resumoAuditoria(poolOuNull) {
    const pool = poolOuNull || (await sql.connect(dbConfig));
    if (!(await auditoriaDisponivel(pool))) {
        return { disponivel: false, eventos_hoje: 0, ultimos_eventos: [] };
    }

    const hoje = await pool.request().query(`
        SELECT COUNT(*) AS n FROM dbo.Audit_Log
        WHERE CAST(dt_evento AS DATE) = CAST(SYSDATETIME() AS DATE)
    `);
    const eventos_hoje = Number(hoje.recordset[0]?.n) || 0;

    const ult = await pool.request().query(`
        SELECT TOP 8 id, categoria, acao, descricao, nome_executor, tipo_executor,
               CONVERT(varchar(19), dt_evento, 120) AS dt_evento
        FROM dbo.Audit_Log
        ORDER BY dt_evento DESC
    `);

    const porCat = await pool.request().query(`
        SELECT LOWER(LTRIM(categoria)) AS categoria, COUNT(*) AS n
        FROM dbo.Audit_Log
        WHERE dt_evento >= DATEADD(day, -7, SYSDATETIME())
        GROUP BY LOWER(LTRIM(categoria))
        ORDER BY n DESC
    `);

    const ultimos = dp.mapListaPii(ult.recordset || []).map((row) => ({
        ...row,
        dt_evento: dtBr.formatarDataHoraBr(row.dt_evento, { vazio: row.dt_evento }),
    }));

    return {
        disponivel: true,
        eventos_hoje,
        ultimos_eventos: ultimos,
        por_categoria_7d: porCat.recordset || [],
    };
}

module.exports = {
    registrarAuditoria,
    listarAuditoria,
    resumoAuditoria,
    auditoriaDisponivel,
    contextoExecutor,
};
