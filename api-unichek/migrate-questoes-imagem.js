/**
 * Adiciona colunas `imagem` e `imagem_altura` em Questoes_Banco e Questoes_Prova.
 * Idempotente — pode rodar várias vezes sem efeitos colaterais.
 * Uso na pasta api-unichek:
 *   npm run migrate-questoes-imagem
 *   ou: node migrate-questoes-imagem.js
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
    console.log('[UniChek] Adicionando colunas de imagem em Questoes_Banco/Questoes_Prova…');
    const pool = await sql.connect(dbConfig);
    try {
        await execFile(pool, 'migracao_questoes_imagem.sql');
        const check = await pool.request().query(`
            SELECT
                COL_LENGTH('dbo.Questoes_Banco', 'imagem') AS qb_img,
                COL_LENGTH('dbo.Questoes_Banco', 'imagem_altura') AS qb_alt,
                COL_LENGTH('dbo.Questoes_Prova', 'imagem') AS qp_img,
                COL_LENGTH('dbo.Questoes_Prova', 'imagem_altura') AS qp_alt
        `);
        const r = check.recordset[0] || {};
        const ok = r.qb_img && r.qb_alt && r.qp_img && r.qp_alt;
        if (ok) {
            console.log('[UniChek] OK — colunas imagem/imagem_altura presentes nas duas tabelas.');
        } else {
            console.warn('[UniChek] Aviso: alguma coluna não foi encontrada após a migração:', r);
        }
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
