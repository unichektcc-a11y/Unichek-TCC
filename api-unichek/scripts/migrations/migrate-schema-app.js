/**
 * Aplica schema_funcionalidades_app.sql
 * Uso: npm run migrate-schema-app
 */
const fs = require('fs');
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const { sqlSchema } = require('../lib/paths');

async function main() {
    console.log('[UniChek] Aplicando schema_funcionalidades_app.sql…');
    const pool = await sql.connect(dbConfig);
    try {
        const sqlText = fs.readFileSync(sqlSchema('schema_funcionalidades_app.sql'), 'utf8');
        const batches = sqlText
            .split(/^\s*GO\s*$/gim)
            .map((s) => s.replace(/^\uFEFF/, '').trim())
            .filter((s) => s.length > 0);
        let n = 0;
        for (const batch of batches) {
            n += 1;
            await pool.request().query(batch);
            console.log(`[UniChek] Lote ${n}/${batches.length} aplicado.`);
        }
        console.log('[UniChek] Schema do app concluído.');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
