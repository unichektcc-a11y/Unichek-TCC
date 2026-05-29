/**
 * Executa um arquivo .sql de migração (lotes separados por GO).
 */
const fs = require('fs');
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const { sqlMigration } = require('./paths');

function splitBatches(sqlText) {
    return sqlText
        .split(/^\s*GO\s*$/gim)
        .map((s) => s.trim())
        .filter(Boolean);
}

async function executarMigracaoSql(fileName, { label } = {}) {
    const fp = sqlMigration(fileName);
    if (!fs.existsSync(fp)) {
        throw new Error(`Arquivo não encontrado: ${fp}`);
    }
    console.log(`[UniChek] ${label || fileName}…`);
    const pool = await sql.connect(dbConfig);
    try {
        const text = fs.readFileSync(fp, 'utf8');
        const batches = splitBatches(text);
        const toRun = batches.length ? batches : [text.trim()];
        for (let i = 0; i < toRun.length; i += 1) {
            if (toRun[i]) await pool.request().query(toRun[i]);
        }
    } finally {
        await pool.close().catch(() => {});
    }
}

module.exports = { executarMigracaoSql, splitBatches, sqlMigration };
