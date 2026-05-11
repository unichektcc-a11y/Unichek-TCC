/**
 * Cria Provas e Questoes_Prova no SQL Server (Somee/local), como em migracao_provas.sql.
 * Ajusta colunas opcao_a…e se a tabela for antiga (migracao_questoes_opcao_texto.sql).
 * Uso: na pasta api-unichek → node migrate-provas.js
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
    /* um único bloco sem GO */
    const toRun = batches.length ? batches : [text.trim()];
    for (let i = 0; i < toRun.length; i += 1) {
        if (toRun[i]) await pool.request().query(toRun[i]);
    }
}

async function main() {
    console.log('[UniChek] Conectando para criar tabelas de provas (Provas / Questoes_Prova)…');
    let pool = await sql.connect(dbConfig);
    try {
        await execFile(pool, 'migracao_provas.sql');
        console.log('[UniChek] migracao_provas.sql aplicado.');
        await execFile(pool, 'migracao_questoes_opcao_texto.sql');
        console.log('[UniChek] migracao_questoes_opcao_texto.sql aplicado (seguro no esquema novo).');
        await execFile(pool, 'migracao_banco_questoes.sql');
        console.log('[UniChek] migracao_banco_questoes.sql aplicado (Questoes_Banco).');
        console.log('[UniChek] Pronto.');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
