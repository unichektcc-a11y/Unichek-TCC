/**
 * Cria tabela Audit_Log no SQL Server.
 * Uso: npm run migrate-auditoria
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dbConfig = require('./dbConfig');

async function main() {
    console.log('[UniChek] Aplicando migração Audit_Log…');
    const pool = await sql.connect(dbConfig);
    try {
        const sqlText = fs.readFileSync(path.join(__dirname, 'migracao_auditoria.sql'), 'utf8');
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
        console.log('[UniChek] Migração de auditoria concluída.');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
