/**
 * Cria a tabela dbo.Questoes_Banco (banco de questões por matéria).
 * Depende de: Materias, Usuarios. Recomendado rodar após migracao_provas.sql.
 * Uso na pasta api-unichek: npm run migrate-banco-questoes
 *    ou: node migrate-banco-questoes.js
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dbConfig = require('./dbConfig');

function splitBatches(sqlText) {
    return sqlText
        .split(/^\s*GO\s*$/gim)
        .map((s) => s.trim())
        .filter(Boolean);
}

async function execFile(pool, fileName) {
    const fp = path.join(__dirname, fileName);
    if (!fs.existsSync(fp)) {
        throw new Error(`Arquivo não encontrado: ${fileName}`);
    }
    const text = fs.readFileSync(fp, 'utf8');
    const batches = splitBatches(text);
    const toRun = batches.length ? batches : [text.trim()];
    for (let i = 0; i < toRun.length; i += 1) {
        if (toRun[i]) await pool.request().query(toRun[i]);
    }
}

async function main() {
    console.log('[UniChek] Criando tabela Questoes_Banco (se ainda não existir)…');
    const pool = await sql.connect(dbConfig);
    try {
        await execFile(pool, 'migracao_banco_questoes.sql');
        const check = await pool.request().query(`
            SELECT OBJECT_ID(N'dbo.Questoes_Banco', N'U') AS table_id
        `);
        const tid = check.recordset[0]?.table_id;
        if (tid) {
            console.log('[UniChek] OK — dbo.Questoes_Banco existe (object_id:', tid, ').');
        } else {
            console.warn('[UniChek] Aviso: não foi possível confirmar OBJECT_ID de Questoes_Banco.');
        }
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
