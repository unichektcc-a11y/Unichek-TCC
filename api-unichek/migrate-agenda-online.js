/**
 * Aplica migracao_agenda_atividade_online.sql no SQL Server (lotes separados por GO).
 * Uso na pasta api-unichek: npm run migrate-agenda-online
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dbConfig = require('./dbConfig');

async function main() {
    console.log('[UniChek] Aplicando migração atividades online (agenda)…');
    const pool = await sql.connect(dbConfig);
    try {
        const sqlText = fs.readFileSync(path.join(__dirname, 'migracao_agenda_atividade_online.sql'), 'utf8');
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
        console.log('[UniChek] Migração concluída.');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
