/**
 * Aplica migracao_agenda.sql no servidor SQL configurado em dbConfig.js.
 * Uso na pasta api-unichek: node migrate-agenda.js
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dbConfig = require('./dbConfig');

async function main() {
    console.log('[UniChek] Conectando ao banco para criar Agenda_Eventos (se não existir)…');
    const pool = await sql.connect(dbConfig);
    try {
        const sqlText = fs.readFileSync(path.join(__dirname, 'migracao_agenda.sql'), 'utf8');
        await pool.request().query(sqlText);
        console.log('[UniChek] Migração da agenda aplicada com sucesso.');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha na migração:', e.message);
    process.exit(1);
});
